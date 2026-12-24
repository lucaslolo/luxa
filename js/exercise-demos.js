// Explication de chaque exercice : le bon geste, l'erreur fréquente, un conseil
// et, dès qu'elle est tournée, une vidéo. S'ouvre depuis la ligne de l'exercice,
// dans le tableau d'une séance et dans le mode séance.
//
// Remplacer une vidéo : déposer un MP4 court et compressé dans assets/videos/
// (hébergé sur le site, aucun service tiers) sous un nouveau nom, car l'ancien
// reste une semaine en cache, puis changer `video`. Avec `null`, la fenêtre ne
// montre que le texte. Vidéos actuelles : animations 3D provisoires, sans son.
// Règles des stations : règlement HYROX Singles.
(() => {
  const demo = (name, steps, mistake, tip, video = null) => Object.freeze({ name, steps: Object.freeze(steps), mistake, tip, video });

  // Reconnues par le début du nom de l'exercice (« Sled Push lourd »).
  const STATIONS = Object.freeze({
    skiErg: demo(
      "SkiErg",
      ["Pieds sur la plateforme, bras tendus en haut.", "Tire vers le bas avec le ventre et le dos, en pliant un peu les hanches et les genoux.", "Finis les mains le long des cuisses, puis remonte en te grandissant."],
      "Tirer seulement avec les bras : ils brûlent avant la fin.",
      "Souffle à chaque tirage et garde un rythme régulier. Pars un peu moins vite que tu ne le voudrais.",
      "assets/videos/skierg.mp4",
    ),
    sledPush: demo(
      "Sled Push",
      ["Mains sur les barres, corps penché, dos plat.", "Pousse le sol derrière toi avec des petits pas, sur l'avant du pied.", "Garde les hanches basses et le traîneau en mouvement."],
      "Se redresser ou s'arrêter souvent : relancer le traîneau coûte plus d'énergie que le garder en mouvement.",
      "Regarde le sol un mètre devant toi. Si tu dois souffler, fais-le au bout d'une longueur.",
      "assets/videos/sled-push.mp4",
    ),
    sledPull: demo(
      "Sled Pull",
      ["Debout dans ta zone, corde tendue, genoux un peu pliés.", "Tire en reculant les hanches, bras presque tendus.", "Reprends la corde plus loin, une main après l'autre, et recommence."],
      "Tirer avec les biceps, debout et raide : les avant-bras lâchent vite.",
      "Laisse le poids du corps faire le travail. Range la corde sur le côté pour ne pas marcher dessus.",
      "assets/videos/sled-pull.mp4",
    ),
    burpees: demo(
      "Burpee Broad Jump",
      ["Mains au sol, juste devant les pieds, puis poitrine au sol.", "Ramène les pieds derrière les mains, sans les dépasser.", "Saute vers l'avant, les deux pieds ensemble, et repose les mains à moins de 30 cm de tes pieds."],
      "Décaler les pieds ou faire un petit pas avant de sauter : ce n'est pas permis en course.",
      "Remonte un pied après l'autre pour économiser ton souffle, puis aligne-les. Fais des sauts moyens et réguliers.",
      "assets/videos/burpee-broad-jump.mp4",
    ),
    row: demo(
      "Rameur",
      ["Pousse d'abord avec les jambes, bras tendus.", "Ouvre ensuite le buste, puis ramène la poignée sous la poitrine.", "Reviens dans l'ordre inverse : bras, buste, jambes."],
      "Tirer avec les bras avant d'avoir poussé avec les jambes.",
      "Pousse fort, reviens lentement : le retour te sert à récupérer.",
      "assets/videos/rameur.mp4",
    ),
    farmersCarry: demo(
      "Farmers Carry",
      ["Une charge de chaque côté, dos plat, pousse dans les jambes pour te relever.", "Bras tendus, épaules basses, buste droit.", "Marche vite, avec des pas courts."],
      "Se pencher ou laisser les charges se balancer.",
      "Serre fort dès le départ et vise zéro pause : poser et reprendre fait perdre du temps.",
      "assets/videos/farmers-carry.mp4",
    ),
    sandbagLunges: demo(
      "Sandbag Lunges",
      ["Sac sur les deux épaules, buste droit.", "Fais un grand pas : le genou arrière touche le sol, sans taper.", "Remonte complètement, hanches et genoux tendus, puis change de jambe."],
      "Ne pas se relever complètement entre deux fentes : la répétition n'est pas valable en course.",
      "Pousse dans le talon avant et garde des pas de même longueur.",
      "assets/videos/sandbag-lunges.mp4",
    ),
    wallBalls: demo(
      "Wall Balls",
      ["Ballon contre la poitrine, pieds à la largeur des épaules.", "Descends jusqu'à avoir les hanches plus basses que les genoux.", "Remonte d'un coup et lance vers la cible, puis rattrape le ballon en redescendant."],
      "Lancer avec les bras seulement, ou ne pas descendre assez : la répétition ne compte pas.",
      "Fais des séries prévues d'avance, avec de courtes pauses, avant d'être épuisé.",
      "assets/videos/wall-balls.mp4",
    ),
  });

  const LIFTS = Object.freeze({
    squat: demo(
      "Squat",
      ["Barre sur le haut du dos, pieds à la largeur des épaules, pointes un peu ouvertes.", "Inspire, bloque le ventre, puis descends entre tes hanches, dos droit.", "Descends au moins jusqu'aux cuisses parallèles au sol, puis pousse dans tout le pied."],
      "Laisser les genoux rentrer vers l'intérieur ou les talons se décoller.",
      "Garde les genoux dans l'axe des pieds. Règle les barres de sécurité juste sous ta position basse.",
      "assets/videos/squat.mp4",
    ),
    bench: demo(
      "Développé couché",
      ["Yeux sous la barre, omoplates serrées, pieds au sol.", "Descends la barre en la contrôlant, jusqu'au bas de la poitrine.", "Pousse vers le haut, en gardant les fesses sur le banc."],
      "Écarter les coudes à angle droit ou faire rebondir la barre sur la poitrine.",
      "Garde les coudes à environ 45 degrés du corps. Avec une charge lourde, demande à quelqu'un de te surveiller.",
      "assets/videos/developpe-couche.mp4",
    ),
    deadlift: demo(
      "Soulevé de terre",
      ["Barre au-dessus du milieu du pied, tibias tout près.", "Dos plat, bras tendus, bloque le ventre.", "Pousse le sol avec les jambes et garde la barre contre toi jusqu'à être debout."],
      "Arrondir le dos ou laisser la barre s'éloigner des jambes.",
      "Tends la barre avant de la décoller, sans à-coup. Si ton dos s'arrondit, baisse la charge.",
      "assets/videos/souleve-de-terre.mp4",
    ),
  });
  // Clé d'un exercice dans le journal ou la bibliothèque. Une variante
  // (`squat-variante`) est un autre mouvement : elle n'a pas de fiche.
  const LIFT_KEYS = { squat: "squat", "back-squat": "squat", bench: "bench", deadlift: "deadlift" };

  const find = ({ key, name }) => LIFTS[LIFT_KEYS[key]] ?? Object.values(STATIONS).find((station) => name.startsWith(station.name)) ?? null;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // Cloudflare envoie les fichiers du site en entier, jamais par morceaux, alors
  // que Safari l'exige d'une adresse vidéo : le fichier est chargé, puis lu
  // depuis la mémoire. Sans réseau, le texte reste seul.
  async function play(player, video, dialog) {
    let url = "";
    dialog.addEventListener("close", () => URL.revokeObjectURL(url));
    try {
      const response = await fetch(video);
      if (!response.ok) throw new Error(`Vidéo indisponible (${response.status}).`);
      const file = await response.blob();
      if (!dialog.open) return;
      url = URL.createObjectURL(file);
      player.src = url;
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) player.play().catch(() => {});
    } catch (error) {
      console.warn("Vidéo non chargée.", error);
      player.remove();
    }
  }

  function open({ name, steps, mistake, tip, video }) {
    const dialog = el("dialog", "exercise-demo");
    const title = el("h2", "exercise-demo-title", name);
    title.id = "exercise-demo-title";
    dialog.setAttribute("aria-labelledby", title.id);
    const body = el("div", "exercise-demo-body");
    if (video) {
      const player = el("video", "exercise-demo-video");
      player.controls = true;
      player.playsInline = true;
      player.muted = true;
      player.loop = true;
      player.setAttribute("aria-label", `Vidéo · ${name}`);
      body.append(player);
      play(player, video, dialog);
    }
    const list = el("ol");
    steps.forEach((step) => list.append(el("li", "", step)));
    body.append(el("h3", "", "Le bon geste"), list, el("h3", "", "L'erreur fréquente"), el("p", "", mistake), el("h3", "", "Le conseil"), el("p", "", tip));
    const close = el("button", "btn btn-outline", "Fermer");
    close.type = "button";
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    dialog.append(title, body, close);
    document.body.append(dialog);
    dialog.showModal();
  }

  // Bouton d'un exercice, ou null s'il n'a pas de fiche. La classe rest-guide
  // l'exclut des empreintes des plans : il ne fait pas partie de leur contenu.
  function button({ key, name }) {
    const found = find({ key, name });
    if (!found) return null;
    const label = found.video ? "Voir la vidéo" : "Comment faire";
    const node = el("button", "rest-guide exercise-demo-open", label);
    node.type = "button";
    node.setAttribute("aria-label", `${label} : ${found.name}`);
    node.addEventListener("click", () => open(found));
    return node;
  }

  // Colonne « Vidéo » d'un tableau de séance, juste à droite de la colonne du
  // repos (`after` : son titre). `items` : { key, name } de chaque ligne. Sans
  // aucune fiche dans la séance, le tableau reste tel quel. La classe
  // rest-guide-cell exclut la colonne des empreintes des plans.
  function addColumn(table, items, after) {
    const buttons = items.map(button);
    if (!buttons.some(Boolean)) return;
    const headings = [...table.tHead.rows[0].cells];
    const index = headings.findIndex((cell) => cell.textContent === after);
    const heading = el("th", "rest-guide-cell", "Vidéo");
    heading.scope = "col";
    headings[index].after(heading);
    [...table.tBodies[0].rows].forEach((row, rowIndex) => {
      const cell = el("td", "rest-guide-cell exercise-demo-cell");
      if (buttons[rowIndex]) cell.append(buttons[rowIndex]);
      row.cells[index].after(cell);
    });
  }

  window.LuxaExerciseDemos = Object.freeze({ STATIONS, LIFTS, button, addColumn });
})();
