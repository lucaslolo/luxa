// Photos et vidéos qu'un membre ajoute à sa page : préparation, envoi et lecture. Utilisé
// par js/member-page.js (membre.html, compte.html) et js/ranking-proofs.js
// (classements.html). La base décide de ce qu'une page montre ; rien n'est gardé sur
// l'appareil. Règles : docs/superpowers/specs/2026-12-24-photos-videos-page/README.md.
(() => {
  const account = window.LuxaAccount;
  // Mêmes limites que l'espace « pages » de Supabase.
  const MAX_SIZE = 20 * 1024 * 1024;
  const VIDEOS = { "video/mp4": "mp4", "video/quicktime": "mov" };
  const EXTENSIONS = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime" };
  const PHOTO_SIDE = 1600;

  // Une photo est redessinée : plus légère, et sans le lieu de la prise de vue.
  async function readPhoto(file, side) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const photo = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!photo) throw new Error("Photo illisible.");
    return photo;
  }

  // ---- Vidéo sans le lieu du tournage ------------------------------------------------
  // Un fichier MP4 ou MOV est une suite de blocs : taille, nom, contenu. Le téléphone note
  // le lieu dans des blocs à part (« meta », « udta »…), inutiles à la lecture. Tout bloc
  // inconnu est vidé sur place : les tailles, donc les images, ne bougent pas.
  const KEPT = {
    file: ["ftyp", "moov", "mdat", "moof", "mfra", "sidx", "styp", "free", "skip", "wide"],
    moov: ["mvhd", "trak", "mvex", "iods"],
    trak: ["tkhd", "mdia", "edts", "tref", "tapt"],
  };
  // Pistes de position des caméras d'action : leurs points sont mêlés aux images.
  const TRACKERS = /gpmd|camm|djmd/;
  const textOf = (bytes) => new TextDecoder("latin1").decode(bytes);
  // Bloc qui commence à `start` : { type, body, end }.
  function readBox(view, start, limit) {
    const type = textOf(new Uint8Array(view.buffer, view.byteOffset + 4, 4));
    let size = view.getUint32(0);
    let head = 8;
    if (size === 1) {
      size = Number(view.getBigUint64(8));
      head = 16;
    } else if (size === 0) size = limit - start;
    if (size < head || start + size > limit) throw new Error("Bloc vidéo illisible.");
    return { type, body: start + head, end: start + size };
  }
  // Blocs à vider dans « moov », en positions relatives au fichier.
  function hiddenIn(bytes, offset, kept) {
    const found = [];
    for (let start = 0; start + 8 <= bytes.length;) {
      const view = new DataView(bytes.buffer, bytes.byteOffset + start, Math.min(16, bytes.length - start));
      const { type, body, end } = readBox(view, start, bytes.length);
      const inside = bytes.subarray(body, end);
      if (type === "trak" && TRACKERS.test(textOf(inside))) throw new Error("Vidéo avec un parcours GPS.");
      if (!kept.includes(type)) found.push({ start: offset + start, body: offset + body, end: offset + end });
      else if (type === "trak") found.push(...hiddenIn(inside, offset + body, KEPT.trak));
      start = end;
    }
    return found;
  }
  async function withoutPlace(file, type) {
    const hidden = [];
    let hasMovie = false;
    for (let start = 0; start + 8 <= file.size;) {
      const head = await file.slice(start, start + 16).arrayBuffer();
      const box = readBox(new DataView(head), start, file.size);
      if (box.type === "moov") {
        hasMovie = true;
        hidden.push(...hiddenIn(new Uint8Array(await file.slice(box.body, box.end).arrayBuffer()), box.body, KEPT.moov));
      } else if (!KEPT.file.includes(box.type)) hidden.push({ ...box, start });
      start = box.end;
    }
    if (!hasMovie) throw new Error("Vidéo sans images.");
    const parts = [];
    let from = 0;
    hidden.forEach(({ start, body, end }) => {
      parts.push(file.slice(from, start + 4), "free", file.slice(start + 8, body), new Uint8Array(end - body));
      from = end;
    });
    return new Blob([...parts, file.slice(from)], { type });
  }

  async function prepare(file) {
    const extension = file.name.split(".").at(-1).toLowerCase();
    const type = file.type || EXTENSIONS[extension] || "";
    if (Object.hasOwn(VIDEOS, type)) {
      if (file.size > MAX_SIZE) throw new Error("Cette vidéo dépasse 20 Mo, le maximum pour ta page. Coupe-la pour ne garder que l'essentiel, ou filme en 1080p ou en 720p.");
      try {
        return { file: await withoutPlace(file, type), extension: VIDEOS[type] };
      } catch (error) {
        console.warn("Vidéo refusée.", error);
        throw new Error("Cette vidéo ne peut pas être préparée : le lieu du tournage n'a pas pu en être retiré.", { cause: error });
      }
    }
    if (type.startsWith("video/")) throw new Error("Il faut une vidéo MP4 ou MOV.");
    try {
      return { file: await readPhoto(file, PHOTO_SIDE), extension: "jpg" };
    } catch (error) {
      console.warn("Photo refusée.", error);
      throw new Error("Ce fichier ne peut pas être lu. Choisis une photo JPEG ou PNG, ou une vidéo MP4 ou MOV.", { cause: error });
    }
  }

  function reasonOf({ message = "" }) {
    if (/luxa-media-count/.test(message)) return "Ta page a déjà 12 photos ou 3 vidéos : retires-en une d'abord.";
    if (/luxa-media-full/.test(message)) return "Il n'y a plus de place pour l'instant. Réessaie plus tard.";
    if (/luxa-media-record/.test(message)) return "Tes records ont changé entre-temps. Recharge la page, puis recommence.";
    return "Le fichier n'a pas pu être envoyé. Vérifie ta connexion, puis réessaie.";
  }
  const attempt = async (call) => {
    try {
      return await call();
    } catch (error) {
      return { data: null, error };
    }
  };

  window.LuxaPageMedia = Object.freeze({
    readPhoto,
    // Ajoute un fichier à la page du membre connecté, rattaché à une performance ou non.
    // En cas d'échec, lève une erreur dont le message s'affiche tel quel.
    async send(file, skill = null) {
      const ready = await prepare(file);
      const { data: path, error } = await attempt(() => account.pageMedia.add(ready.extension, skill));
      if (error) throw new Error(reasonOf(error), { cause: error });
      const sent = await attempt(() => account.pageMedia.upload(path, ready.file));
      if (!sent.error) return;
      await attempt(() => account.pageMedia.remove(path)); // rend la place réservée
      throw new Error(reasonOf(sent.error), { cause: sent.error });
    },
  });
})();
