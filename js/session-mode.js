// Mode séance : la séance en plein écran, un exercice à la fois. Chaque série
// se coche en direct et lance le repos ; à la fin, le formulaire de validation
// habituel (js/session-tracker.js) est déjà rempli, il reste à l'enregistrer.
// La séance en cours est gardée dans sessionStorage : elle survit à un
// rechargement de l'onglet, pas à sa fermeture ni à la déconnexion.
(() => {
  const DRAFT_KEY = "luxa-session-draft";
  const MAX_SETS = 20;
  const NEXT_SET = "série suivante";

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (className, text, onClick) => {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  };
  const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const toKg = (value) => {
    const kg = Number(String(value).replace(",", "."));
    return Number.isFinite(kg) && kg > 0 && kg <= 1000 ? kg : null;
  };

  // « 2 min 30 à 3 min » → 150 s, « 45 à 60 s » → 45 s, « Sans pause » → 0.
  function restSeconds(text) {
    const minutes = /^(\d+)(?: à \d+)? min(?: (\d+))?/.exec(text || "");
    if (minutes) return Number(minutes[1]) * 60 + Number(minutes[2] || 0);
    const seconds = /^(\d+)(?: à \d+)? s(?:\b|$)/.exec(text || "");
    return seconds ? Number(seconds[1]) : 0;
  }

  function setCount({ item, dose }) {
    const planned = item?.target.sets ?? item?.target.rounds ?? Number(/^(\d+)(?: à \d+)? (?:×|séries|tours)/.exec(dose || "")?.[1] ?? 1);
    return Math.min(MAX_SETS, Math.max(1, planned));
  }

  // Les stations d'un tour hybride ou d'une simulation ne sont pas des
  // exercices à part : elles décrivent le tour.
  function groupSteps(steps) {
    const out = [];
    steps.forEach((step) => {
      const previous = out[out.length - 1];
      if ((!step.item || step.item.optional) && previous?.item?.kind === "rounds") previous.parts.push(step);
      else out.push({ ...step, parts: [] });
    });
    return out;
  }

  // ---- Quand se reposer, et combien de temps ----------------------------------
  // Mêmes règles que le décompte du mode séance : le repos indiqué se prend
  // après chaque série, y compris la dernière, avant l'exercice suivant.
  const between = (item) => (item?.kind === "run" ? "entre les répétitions" : "entre les séries");
  const isRepeated = ({ dose }) => !/^1 ×/.test(dose) && /×|séries|tours/.test(dose);

  // Précisions placées sous le repos d'un exercice. `next` : un autre exercice suit.
  function restLines(step, next, stations = 0) {
    const { rest, item } = step;
    if (item?.kind === "rounds") {
      if (item.key.endsWith("-circuit")) return ["Un tour = 1 km de course, puis toute la liste, dans l'ordre et sans pause. Le repos se prend à la fin du tour."];
      const again = setCount(step) > stations ? " Liste finie : reprends au début." : "";
      return stations ? [`Un tour = 1 km de course, puis une station de la liste, dans l'ordre.${again}`] : [];
    }
    if (rest === "—") return next ? ["enchaîne avec l'exercice suivant"] : [];
    if (rest.startsWith("puis")) return [];
    return [
      ...(isRepeated(step) ? [between(item)] : []),
      ...(next ? [`${isRepeated(step) ? `puis ${rest} ` : ""}avant l'exercice suivant`] : []),
    ];
  }

  // Mode d'emploi d'un tableau de séance. steps : [{ dose, rest, item }], une
  // par ligne. `intro` : phrase d'exemple tirée du premier exercice à séries,
  // `rests` : précisions de chaque ligne (null si rien à préciser).
  // La classe rest-guide est ignorée par tests/plan-fingerprints.spec.js.
  function restGuide(steps) {
    const rests = steps.map((step, index) => {
      if (step.item?.optional) return null;
      const after = steps.slice(index + 1);
      const lines = restLines(step, after.some((other) => !other.item?.optional), after.filter((other) => other.item?.optional).length);
      if (!lines.length) return null;
      const node = el("small", "rest-guide");
      node.append(...lines.map((line) => el("span", "", line)));
      return node;
    });
    const example = steps
      .filter((step) => step.item?.kind === "strength")
      .map((step) => /^(\d+) × (.+?)(?: à .*)?$/.exec(step.dose))
      .find((match) => match && Number(match[1]) > 1);
    if (!example) return { intro: null, rests };
    const [, sets, reps] = example;
    const intro = el(
      "p",
      "rest-guide rest-guide-intro",
      `« ${sets} × ${reps} » : fais 1 série de ${reps}${/^[\d–-]+$/.test(reps) ? " répétitions" : ""}, repose-toi, puis recommence jusqu'à ${sets} séries.${steps.length > 1 ? " Après la dernière série, repose-toi encore, puis passe à l'exercice suivant." : ""}`,
    );
    return { intro, rests };
  }

  // Utile dès qu'il y a des séries à compter ; une sortie de course seule se
  // suit avec une montre.
  const isUseful = (steps) => steps.some((step) => ["strength", "rounds", "time"].includes(step.item?.kind));

  // ---- Séance en cours -----------------------------------------------------------
  function readDraft(id) {
    try {
      const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY));
      return draft && draft.id === id ? draft : null;
    } catch {
      return null;
    }
  }
  function writeDraft(draft) {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch (error) {
      console.warn("Séance en cours non gardée.", error);
    }
  }
  function clearDraft() {
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* stockage indisponible : rien à effacer */
    }
  }

  // État de départ, complété par la séance en cours si elle correspond encore
  // au programme (il a pu être recalculé entre-temps).
  function startState(id, steps) {
    const draft = readDraft(id);
    return {
      id,
      startedAt: draft?.startedAt ?? new Date().toISOString(),
      step: Math.min(steps.length, Math.max(0, Math.trunc(Number(draft?.step)) || 0)),
      restEnd: Number(draft?.restEnd) || 0,
      // Ce qui suit le repos en cours : la série suivante, ou un exercice.
      restBefore: String(draft?.restBefore || NEXT_SET),
      sound: draft?.sound !== false,
      steps: steps.map((step, index) => {
        const known = draft?.steps?.[index]?.name === step.name ? draft.steps[index] : null;
        return {
          name: step.name,
          load: known ? toKg(known.load) : (step.item?.target.load ?? null),
          sets: Array.from({ length: setCount(step) }, (_, set) => {
            const reps = known?.sets?.[set]?.reps;
            return {
              done: known?.sets?.[set]?.done === true,
              reps: Number.isInteger(reps) && reps >= 0 && reps <= 200 ? reps : (step.item?.target.reps ?? null),
            };
          }),
        };
      }),
    };
  }

  // Résultat d'un exercice, au format du journal.
  function resultOf(item, { sets, load }) {
    const ticked = sets.filter((set) => set.done).length;
    const complete = ticked === sets.length;
    const skipped = ticked === 0;
    if (item.kind === "rounds") return { done: complete, actual: complete ? {} : { rounds: ticked }, skipped };
    // Un exercice passé n'a ni répétitions ni charge : rien n'a été soulevé.
    if (item.kind !== "strength" || skipped) return { done: complete, actual: {}, skipped };
    const planned = item.target.reps;
    // Sous la charge calculée par le programme, l'objectif n'est pas atteint.
    const lighter = !item.logLoad && item.target.load && load !== null && load < item.target.load;
    const done = complete && !lighter && sets.every((set) => set.reps >= planned);
    const reps = Math.floor(sets.reduce((sum, set) => sum + (set.done ? set.reps : 0), 0) / sets.length);
    const setReps = sets.map((set) => (set.done ? set.reps : 0));
    return { done, actual: { ...(done ? {} : { reps }), ...(load === null ? {} : { load }) }, setReps, skipped };
  }

  let current = null;

  // config.id, config.title, config.intro : séance
  // config.steps : [{ name, dose, detail, rest, note, item }] (item : objectif
  // suivi par le journal, absent pour un exercice non suivi)
  // config.buildForm(results, onSaved, startedAt) : formulaire de validation rempli
  // config.onClose() : appelé à la fermeture
  function open(config) {
    if (current) return;
    const steps = groupSteps(config.steps);
    const state = startState(config.id, steps);
    const save = () => writeDraft(state);

    const dialog = el("dialog", "session-mode");
    const heading = el("h2", "session-mode-title", config.title);
    heading.id = "session-mode-title";
    dialog.setAttribute("aria-labelledby", heading.id);
    const progress = el("p", "session-mode-progress");
    const head = el("div", "session-mode-head");
    const headText = el("div");
    headText.append(progress, heading);
    head.append(headText, button("btn btn-outline", "Quitter", () => dialog.close()));
    const body = el("div", "session-mode-body");
    const status = el("p", "visually-hidden");
    status.setAttribute("role", "status");

    // ---- Repos ----
    const timer = el("div", "session-mode-rest");
    const time = el("span", "session-mode-clock");
    time.setAttribute("role", "timer");
    time.setAttribute("aria-label", "Repos restant");
    const sound = button("session-mode-sound", "", () => {
      state.sound = !state.sound;
      save();
      syncSound();
    });
    const syncSound = () => {
      sound.textContent = state.sound ? "Couper le son" : "Activer le son";
    };
    syncSound();
    const restLabel = el("span", "session-mode-rest-label");
    timer.append(
      restLabel,
      time,
      button("btn btn-outline", "+15 s", () => startRest(Math.max(0, remaining()) + 15)),
      button("btn btn-outline", "Passer", () => stopRest()),
    );
    let interval = 0;
    let audio = null;
    const remaining = () => Math.ceil((state.restEnd - Date.now()) / 1000);
    function beep() {
      navigator.vibrate?.([200, 100, 200]);
      if (!state.sound || !audio) return;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = 880;
      volume.gain.setValueAtTime(0.25, audio.currentTime);
      volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.6);
      tone.connect(volume).connect(audio.destination);
      tone.start();
      tone.stop(audio.currentTime + 0.6);
    }
    function tick() {
      const left = remaining();
      if (left > 0) {
        time.textContent = clock(left);
        return;
      }
      stopRest();
      beep();
      status.textContent = `Repos terminé : ${state.restBefore}.`;
    }
    function runTimer() {
      window.clearInterval(interval);
      timer.hidden = remaining() <= 0;
      if (timer.hidden) return;
      restLabel.textContent = `Repos avant : ${state.restBefore}`;
      time.textContent = clock(remaining());
      interval = window.setInterval(tick, 250);
    }
    function startRest(seconds) {
      if (!seconds) return;
      status.textContent = "";
      // Le son doit être préparé pendant un toucher (règle des navigateurs).
      try {
        audio ??= new AudioContext();
        if (audio.state === "suspended") audio.resume().catch(() => {});
      } catch {
        audio = null;
      }
      state.restEnd = Date.now() + seconds * 1000;
      save();
      runTimer();
    }
    function stopRest() {
      state.restEnd = 0;
      save();
      window.clearInterval(interval);
      timer.hidden = true;
    }

    // ---- Écran allumé pendant la séance (si le navigateur le permet) ----
    let wakeLock = null;
    async function keepAwake() {
      if (document.visibilityState !== "visible" || !dialog.open) return;
      try {
        wakeLock = (await navigator.wakeLock?.request("screen")) ?? null;
        if (!dialog.open) wakeLock?.release();
      } catch {
        wakeLock = null;
      }
    }

    // ---- Un exercice ----
    function setRow(step, data, index) {
      const set = data.sets[index];
      const unit = step.item?.kind === "rounds" ? "Tour" : "Série";
      const name = `${unit} ${index + 1}`;
      const row = el("li", `session-mode-set${set.done ? " is-done" : ""}`);
      row.append(el("span", "session-mode-set-name", name));
      if (set.reps !== null) {
        const value = el("output", "session-mode-reps", `${set.reps} reps`);
        const change = (delta) => {
          set.reps = Math.min(200, Math.max(0, set.reps + delta));
          value.textContent = `${set.reps} reps`;
          save();
        };
        const less = button("session-mode-step", "−", () => change(-1));
        less.setAttribute("aria-label", `${name} : une répétition de moins`);
        const more = button("session-mode-step", "+", () => change(1));
        more.setAttribute("aria-label", `${name} : une répétition de plus`);
        const counter = el("span", "session-mode-counter");
        counter.append(less, value, more);
        row.append(counter);
      }
      const check = button("session-mode-check", set.done ? "Fait" : "Valider", () => {
        set.done = !set.done;
        save();
        check.textContent = set.done ? "Fait" : "Valider";
        check.setAttribute("aria-pressed", String(set.done));
        row.classList.toggle("is-done", set.done);
        if (!set.done) return;
        const complete = data.sets.every((entry) => entry.done);
        if (complete && state.step === steps.length - 1) stopRest();
        else {
          state.restBefore = complete ? steps[state.step + 1].name : step.item?.kind === "rounds" ? "tour suivant" : NEXT_SET;
          startRest(restSeconds(step.rest));
        }
        // La série suivante (ou les boutons) reste visible au-dessus du repos.
        const next = row.nextElementSibling ?? body.querySelector(".session-mode-nav");
        next.scrollIntoView({ block: "nearest" });
      });
      check.setAttribute("aria-pressed", String(set.done));
      check.setAttribute("aria-label", `Valider : ${name.toLowerCase()}`);
      row.append(check);
      return row;
    }

    function loadField(data, onChange) {
      const label = el("label", "performance-field session-mode-load", "Charge utilisée");
      const wrap = el("span", "performance-input-wrap");
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0.5";
      input.max = "1000";
      input.step = "0.5";
      input.inputMode = "decimal";
      if (data.load !== null) input.value = String(data.load);
      input.addEventListener("input", () => {
        data.load = toKg(input.value);
        save();
        onChange();
      });
      wrap.append(input, el("span", "", "kg"));
      label.append(wrap);
      return label;
    }

    function renderStep() {
      const step = steps[state.step];
      const data = state.steps[state.step];
      progress.textContent = `Exercice ${state.step + 1} sur ${steps.length}`;
      const title = el("h3", "session-mode-exercise", step.name);
      title.tabIndex = -1;
      const nodes = [];
      if (state.step === 0 && config.intro) nodes.push(el("p", "session-mode-intro", config.intro));
      nodes.push(title, el("p", "session-mode-dose", [step.dose, step.detail].filter(Boolean).join(" · ")));
      const demo = window.LuxaExerciseDemos.button({ key: step.item?.key, name: step.name });
      if (demo) nodes.push(demo);
      const drawing = el("div", "session-mode-visual");
      const draw = () => {
        const visual = window.LuxaSessionVisuals.visual(step.item, { load: data.load, withPlates: true });
        drawing.replaceChildren(...(visual ? [visual] : []));
      };
      draw();
      nodes.push(drawing);
      if (restSeconds(step.rest)) {
        const lines = restLines(step, state.step < steps.length - 1);
        const rest = el("p", "session-mode-hint", `Repos : ${step.rest} ${lines.join(", ")} `);
        rest.append(sound);
        nodes.push(rest);
      }
      if (step.note) nodes.push(el("p", "session-mode-hint", step.note));
      if (step.parts.length) {
        const parts = el("ul", "session-mode-parts");
        step.parts.forEach((part) => {
          const line = el("li", "", `${part.name} · ${part.dose} · ${part.detail}`);
          const demo = window.LuxaExerciseDemos.button({ key: part.item?.key, name: part.name });
          if (demo) line.append(demo);
          const badge = window.LuxaSessionVisuals.visual(part.item);
          if (badge) line.append(badge);
          parts.append(line);
        });
        nodes.push(parts);
      }
      if (step.item?.kind === "strength" && (step.item.logLoad || step.item.target.load)) nodes.push(loadField(data, draw));
      const sets = el("ol", "session-mode-sets");
      data.sets.forEach((_, index) => sets.append(setRow(step, data, index)));
      nodes.push(sets, navigation());
      body.replaceChildren(...nodes);
      title.focus();
    }

    function renderEnd() {
      progress.textContent = "Séance terminée";
      stopRest();
      const title = el("h3", "session-mode-exercise", "Vérifie et enregistre");
      title.tabIndex = -1;
      const results = new Map();
      steps.forEach((step, index) => {
        if (step.item) results.set(step.item.key, resultOf(step.item, state.steps[index]));
      });
      const form = config.buildForm(results, () => {
        clearDraft();
        dialog.close();
      }, state.startedAt);
      body.replaceChildren(title, form, navigation());
      title.focus();
    }

    function navigation() {
      const nav = el("div", "session-mode-nav");
      const go = (step) => {
        state.step = step;
        save();
        render();
      };
      if (state.step > 0) nav.append(button("btn btn-outline", "Précédent", () => go(state.step - 1)));
      if (state.step < steps.length) {
        const last = state.step === steps.length - 1;
        nav.append(button("btn btn-primary", last ? "Terminer la séance" : "Exercice suivant", () => go(state.step + 1)));
      }
      return nav;
    }
    function render() {
      if (state.step >= steps.length) renderEnd();
      else renderStep();
      body.scrollTop = 0;
    }

    // Déconnexion ou changement de compte : la séance en cours disparaît.
    const onStorage = (event) => {
      if (event.key === null) dialog.close();
    };
    dialog.addEventListener("close", () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", keepAwake);
      window.removeEventListener("storage", onStorage);
      wakeLock?.release().catch(() => {});
      audio?.close().catch(() => {});
      dialog.remove();
      current = null;
      config.onClose?.();
    });
    document.addEventListener("visibilitychange", keepAwake);
    window.addEventListener("storage", onStorage);

    dialog.append(head, body, timer, status);
    document.body.append(dialog);
    current = dialog;
    dialog.showModal();
    save();
    render();
    runTimer();
    keepAwake();
  }

  window.addEventListener("storage", (event) => {
    if (event.key === null) clearDraft();
  });

  window.LuxaSessionMode = Object.freeze({
    open,
    isUseful,
    restGuide,
    hasDraft: (id) => readDraft(id) !== null,
    discard: (id) => {
      if (readDraft(id)) clearDraft();
    },
  });
})();
