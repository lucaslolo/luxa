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
  // Autres exercices des séances HYROX (sauf la course), remplacements compris.
  // `names` : noms exacts affichés dans les séances.
  const OTHERS = Object.freeze({
    bulgarian: Object.freeze({
      names: Object.freeze(["Fentes bulgares", "Fente bulgare"]),
      ...demo(
        "Fentes bulgares",
        ["Pied arrière posé sur un banc, pied avant assez loin devant.", "Descends à la verticale, jusqu'à avoir la cuisse avant presque à l'horizontale.", "Pousse dans tout le pied avant pour remonter."],
        "Pousser avec la jambe arrière ou laisser le genou avant rentrer vers l'intérieur.",
        "Commence par ta jambe la plus faible et fais le même nombre de répétitions de l'autre côté.",
        "assets/videos/fentes-bulgares.mp4",
      ),
    }),
    stepUps: Object.freeze({
      names: Object.freeze(["Step-ups lestés"]),
      ...demo(
        "Step-ups lestés",
        ["Un haltère dans chaque main, un pied entier sur la caisse.", "Pousse dans le pied posé en haut pour monter, buste droit.", "Tends la hanche en haut, puis redescends en contrôlant."],
        "Se donner de l'élan avec le pied resté au sol.",
        "Choisis une caisse qui place ta cuisse à l'horizontale au départ, pas plus haut.",
        "assets/videos/step-ups.mp4",
      ),
    }),
    pushUps: Object.freeze({
      names: Object.freeze(["Pompes", "Pompes lestées ou strictes"]),
      ...demo(
        "Pompes",
        ["Mains un peu plus larges que les épaules, corps droit de la tête aux talons.", "Descends la poitrine près du sol, coudes à environ 45 degrés du corps.", "Pousse le sol jusqu'à tendre les bras, sans bouger le bassin."],
        "Laisser le bassin tomber ou ne faire que la moitié du mouvement.",
        "Serre les fessiers et le ventre. Si ta ligne casse, finis la série mains surélevées.",
        "assets/videos/pompes.mp4",
      ),
    }),
    plank: Object.freeze({
      names: Object.freeze(["Gainage", "Planche"]),
      ...demo(
        "Gainage",
        ["Avant-bras au sol, coudes sous les épaules.", "Corps droit : ventre et fessiers serrés.", "Tiens la position en respirant normalement."],
        "Creuser le bas du dos ou monter les fesses.",
        "Arrête la série dès que ta position se dégrade : 30 secondes propres valent mieux que 60 mal tenues.",
        "assets/videos/gainage.mp4",
      ),
    }),
    pogo: Object.freeze({
      names: Object.freeze(["Sauts pogo"]),
      ...demo(
        "Sauts pogo",
        ["Debout, pieds sous les hanches, genoux presque tendus.", "Rebondis sur l'avant des pieds, avec les chevilles.", "Touche le sol le moins longtemps possible, puis repars."],
        "Plier beaucoup les genoux : ce ne sont plus les chevilles qui travaillent.",
        "Cherche des petits rebonds rapides, pas la hauteur. Arrête si un tendon fait mal.",
        "assets/videos/sauts-pogo.mp4",
      ),
    }),
    pullUps: Object.freeze({
      names: Object.freeze(["Tractions"]),
      ...demo(
        "Tractions",
        ["Mains un peu plus larges que les épaules, bras tendus.", "Baisse d'abord les épaules, puis tire les coudes vers le bas.", "Passe le menton au-dessus de la barre et redescends en contrôlant."],
        "Se balancer pour monter ou ne pas retendre les bras en bas.",
        "Si tu ne finis pas la série, prends un élastique plutôt que de raccourcir le mouvement.",
        "assets/videos/tractions.mp4",
      ),
    }),
    standingCalf: Object.freeze({
      names: Object.freeze(["Mollets debout, jambe tendue"]),
      ...demo(
        "Mollets debout, jambe tendue",
        ["Avant du pied sur une marche, une main au mur pour l'équilibre.", "Monte sur la pointe en 3 secondes, genou tendu.", "Redescends en 3 secondes, sans élan."],
        "Rebondir en bas : le tendon travaille moins et prend un choc.",
        "Garde l'appui sur le gros orteil. Si le tendon d'Achille est sensible, ne descends pas plus bas que la marche.",
        "assets/videos/mollets-debout.mp4",
      ),
    }),
    seatedCalf: Object.freeze({
      names: Object.freeze(["Mollets assis, genou plié"]),
      ...demo(
        "Mollets assis, genou plié",
        ["Assis, avant du pied sur une cale, la charge posée sur le genou.", "Monte le talon en 3 secondes.", "Redescends en 3 secondes, sans élan."],
        "Mettre trop lourd et ne monter le talon qu'à moitié.",
        "Genou plié, c'est le soléaire qui travaille : le muscle qui te porte pendant toute la course.",
        "assets/videos/mollets-assis.mp4",
      ),
    }),
    wallSit: Object.freeze({
      names: Object.freeze(["Chaise contre un mur", "Chaise contre le mur (isométrie)"]),
      ...demo(
        "Chaise contre un mur",
        ["Dos à plat contre le mur, pieds à la largeur des hanches.", "Descends jusqu'à avoir les cuisses presque à l'horizontale.", "Tiens la position, le poids réparti dans tout le pied."],
        "Appuyer les mains sur les cuisses pour tenir plus longtemps.",
        "Si les genoux tirent, remonte de quelques centimètres.",
        "assets/videos/chaise-mur.mp4",
      ),
    }),
    singleBridge: Object.freeze({
      names: Object.freeze(["Pont sur une jambe, maintenu", "Pont fessier sur une jambe"]),
      ...demo(
        "Pont sur une jambe",
        ["Sur le dos, un pied au sol, l'autre jambe tendue.", "Pousse dans le talon et monte le bassin.", "Tiens en haut, le bassin bien à plat."],
        "Laisser le bassin descendre du côté de la jambe tendue.",
        "Éloigne un peu le pied du bassin pour sentir davantage l'arrière de la cuisse.",
        "assets/videos/pont-une-jambe.mp4",
      ),
    }),
    ankle: Object.freeze({
      names: Object.freeze(["Cheville, genou vers le mur"]),
      ...demo(
        "Cheville, genou vers le mur",
        ["Un genou au sol, le pied avant à quelques centimètres du mur.", "Avance le genou vers le mur, dans l'axe du pied.", "Reviens et recommence, sans décoller le talon."],
        "Laisser le talon se lever pour toucher le mur.",
        "Quand ton genou touche facilement, recule le pied d'un centimètre.",
        "assets/videos/cheville-mur.mp4",
      ),
    }),
    hipFlexor: Object.freeze({
      names: Object.freeze(["Fente basse, fléchisseurs de hanche"]),
      ...demo(
        "Fente basse, fléchisseurs de hanche",
        ["Un genou au sol, l'autre pied loin devant.", "Serre le fessier de la jambe arrière, buste droit.", "Avance le bassin jusqu'à sentir l'avant de la hanche, puis tiens."],
        "Cambrer le bas du dos au lieu d'avancer le bassin.",
        "Respire lentement et gagne un peu d'amplitude à chaque expiration.",
        "assets/videos/fente-basse.mp4",
      ),
    }),
    legSwing: Object.freeze({
      names: Object.freeze(["Balancements de jambe"]),
      ...demo(
        "Balancements de jambe",
        ["Debout, une main sur un appui.", "Balance la jambe d'avant en arrière, sans forcer.", "Augmente l'amplitude petit à petit."],
        "Lancer la jambe de toutes ses forces ou arrondir le dos.",
        "Garde le buste immobile : seule la hanche bouge.",
        "assets/videos/balancements-jambe.mp4",
      ),
    }),
    rotation: Object.freeze({
      names: Object.freeze(["Fente avec rotation du buste"]),
      ...demo(
        "Fente avec rotation du buste",
        ["Grande fente avant, les deux mains au sol à l'intérieur du pied.", "Ouvre le buste et monte une main vers le plafond en expirant.", "Suis la main du regard, puis reviens."],
        "Tourner seulement le bras, sans ouvrir le buste.",
        "Pose le genou arrière au sol si tu perds l'équilibre.",
        "assets/videos/fente-rotation.mp4",
      ),
    }),
    plainBurpees: Object.freeze({
      names: Object.freeze(["Burpees"]),
      ...demo(
        "Burpees",
        ["Mains au sol, puis poitrine au sol.", "Ramène les pieds près des mains et relève-toi.", "Saute sur place, bras au-dessus de la tête."],
        "Partir trop vite et devoir s'arrêter au bout de 10 répétitions.",
        "Garde un rythme que tu peux tenir. Si ta séance indique « sans saut », recule un pied après l'autre et finis debout.",
        "assets/videos/burpees.mp4",
      ),
    }),
    mobility: Object.freeze({
      names: Object.freeze(["Mobilité"]),
      ...demo(
        "Mobilité",
        ["Chevilles : genou vers le mur, talon au sol.", "Hanches : fente basse tenue, puis balancements de jambe.", "Haut du dos : fente avec rotation du buste."],
        "Forcer ou donner des à-coups pour aller plus loin.",
        "Enchaîne les quatre mouvements de la vidéo, une minute par côté, et recommence.",
        "assets/videos/mobilite.mp4",
      ),
    }),
    standards: Object.freeze({
      names: Object.freeze(["Normes"]),
      ...demo(
        "Normes",
        ["Burpee : poitrine au sol, puis saut les deux pieds ensemble.", "Wall ball : hanches plus basses que les genoux en bas.", "Le ballon touche la cible à chaque répétition."],
        "Raccourcir le mouvement avec la fatigue : la répétition ne compte pas.",
        "Filme-toi de profil et compte seulement les répétitions valables.",
        "assets/videos/normes.mp4",
      ),
    }),
    gobletSquat: Object.freeze({
      names: Object.freeze(["Goblet squat"]),
      ...demo(
        "Goblet squat",
        ["L'haltère à la verticale contre la poitrine, coudes vers le bas.", "Descends entre tes hanches, buste droit.", "Pousse dans tout le pied pour remonter."],
        "Laisser l'haltère s'éloigner de la poitrine et tirer le buste vers l'avant.",
        "En bas, tes coudes passent à l'intérieur des genoux : c'est un bon repère de profondeur.",
        "assets/videos/goblet-squat.mp4",
      ),
    }),
    legPress: Object.freeze({
      names: Object.freeze(["Presse à cuisses (amplitude contrôlée)"]),
      ...demo(
        "Presse à cuisses",
        ["Dos et bassin bien calés, pieds à la largeur des hanches.", "Descends la charge en contrôlant, genoux dans l'axe des pieds.", "Pousse sans bloquer les genoux en haut."],
        "Descendre trop bas : le bassin se décolle et le bas du dos s'arrondit.",
        "Arrête la descente juste avant que ton bassin bouge.",
        "assets/videos/presse-cuisses.mp4",
      ),
    }),
    bodyweightSquat: Object.freeze({
      names: Object.freeze(["Squat au poids du corps"]),
      ...demo(
        "Squat au poids du corps",
        ["Pieds à la largeur des épaules, bras devant toi.", "Descends entre tes hanches, talons au sol.", "Remonte en poussant dans tout le pied."],
        "Décoller les talons ou laisser les genoux rentrer.",
        "Trop facile ? Descends en 3 secondes et marque une pause en bas.",
        "assets/videos/squat-poids-du-corps.mp4",
      ),
    }),
    chairStand: Object.freeze({
      names: Object.freeze(["Assis-debout depuis une chaise"]),
      ...demo(
        "Assis-debout depuis une chaise",
        ["Assis au bord de la chaise, pieds sous les genoux.", "Penche le buste vers l'avant et lève-toi.", "Rassieds-toi lentement, sans te laisser tomber."],
        "Se laisser tomber sur la chaise à la descente.",
        "Cale la chaise contre un mur pour qu'elle ne glisse pas.",
        "assets/videos/assis-debout.mp4",
      ),
    }),
    romanianDeadlift: Object.freeze({
      names: Object.freeze(["Soulevé de terre roumain"]),
      ...demo(
        "Soulevé de terre roumain",
        ["Debout, un haltère dans chaque main, genoux à peine pliés.", "Recule les hanches, dos plat, les haltères près des jambes.", "Remonte en poussant les hanches vers l'avant."],
        "Plier les genoux comme pour un squat ou arrondir le dos.",
        "Arrête la descente quand l'arrière des cuisses tire.",
        "assets/videos/souleve-de-terre-roumain.mp4",
      ),
    }),
    bandDeadlift: Object.freeze({
      names: Object.freeze(["Soulevé de terre roumain à l'élastique"]),
      ...demo(
        "Soulevé de terre roumain à l'élastique",
        ["Debout sur l'élastique, une extrémité dans chaque main.", "Recule les hanches, dos plat, genoux à peine pliés.", "Remonte en serrant les fessiers."],
        "Tirer avec les bras au lieu de pousser les hanches.",
        "Pour plus de résistance, écarte les pieds sur l'élastique.",
        "assets/videos/souleve-de-terre-elastique.mp4",
      ),
    }),
    hipThrust: Object.freeze({
      names: Object.freeze(["Hip thrust"]),
      ...demo(
        "Hip thrust",
        ["Haut du dos sur un banc, charge sur les hanches.", "Pousse dans les talons et monte le bassin.", "Serre les fessiers en haut, puis redescends en contrôlant."],
        "Cambrer le dos en haut au lieu de serrer les fessiers.",
        "En haut, tes tibias doivent être à la verticale. Sinon, déplace tes pieds.",
        "assets/videos/hip-thrust.mp4",
      ),
    }),
    gluteBridge: Object.freeze({
      names: Object.freeze(["Pont fessier"]),
      ...demo(
        "Pont fessier",
        ["Sur le dos, pieds à plat, genoux pliés.", "Pousse dans les talons et monte le bassin.", "Serre les fessiers une seconde en haut, puis redescends."],
        "Pousser avec le bas du dos au lieu des fessiers.",
        "Trop facile ? Tiens 3 secondes en haut à chaque répétition.",
        "assets/videos/pont-fessier.mp4",
      ),
    }),
    dumbbellBench: Object.freeze({
      names: Object.freeze(["Développé couché haltères (prise neutre)"]),
      ...demo(
        "Développé couché haltères",
        ["Sur le dos, un haltère dans chaque main, paumes face à face.", "Descends les haltères de chaque côté de la poitrine.", "Pousse vers le haut, omoplates serrées."],
        "Descendre trop vite ou décoller les fesses du banc.",
        "Garde les coudes près du corps : les épaules forcent moins.",
        "assets/videos/developpe-halteres.mp4",
      ),
    }),
    inclinePushUps: Object.freeze({
      names: Object.freeze(["Pompes inclinées (mains sur un plan surélevé)"]),
      ...demo(
        "Pompes inclinées",
        ["Mains sur un support stable, corps droit.", "Descends la poitrine vers le bord du support.", "Pousse jusqu'à tendre les bras."],
        "Laisser le bassin tomber vers le support.",
        "Plus le support est haut, plus c'est facile. Baisse-le quand tu progresses.",
        "assets/videos/pompes-inclinees.mp4",
      ),
    }),
    bandPress: Object.freeze({
      names: Object.freeze(["Développé à l'élastique"]),
      ...demo(
        "Développé à l'élastique",
        ["L'élastique fixé derrière toi à hauteur de poitrine, un pied devant.", "Pousse les mains vers l'avant jusqu'à tendre les bras.", "Reviens lentement, sans te laisser tirer en arrière."],
        "Cambrer le dos ou relâcher d'un coup au retour.",
        "Avance d'un pas pour rendre l'exercice plus dur.",
        "assets/videos/developpe-elastique.mp4",
      ),
    }),
  });

  // Clé d'un exercice dans le journal ou la bibliothèque. Une variante
  // (`squat-variante`) est un autre mouvement : elle est reconnue à son nom.
  const LIFT_KEYS = { squat: "squat", "back-squat": "squat", bench: "bench", deadlift: "deadlift" };

  const find = ({ key, name }) => LIFTS[LIFT_KEYS[key]] ?? Object.values(STATIONS).find((station) => name.startsWith(station.name)) ?? Object.values(OTHERS).find((other) => other.names.includes(name)) ?? null;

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

  window.LuxaExerciseDemos = Object.freeze({ STATIONS, LIFTS, OTHERS, button, addColumn });
})();
