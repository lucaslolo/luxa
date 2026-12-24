// Bilan de la semaine et conseils, communs aux cinq programmes d'entraînement
// et à l'accueil membre. Tout vient du journal (js/training-log.js) : séances
// validées, ressenti, douleurs et calendrier du plan. Le site conseille, le
// membre décide : rien n'est allégé ni augmenté sans un clic.
(() => {
  const Log = window.LuxaTrainingLog;
  if (!Log) throw new Error("Le bilan de la semaine nécessite js/training-log.js.");

  const RANK_KEYS = ["bronze", "argent", "or", "elite", "champion", "chad"];
  const FEEL_NAMES = ["", "facile", "comme prévu", "dur", "trop dur"];
  // Semaine allégée : part du volume gardée.
  const LIGHT_VOLUME = 0.75;
  // Séries, répétitions ou tours d'une semaine allégée (au moins `min`).
  const lighten = (value, min = 1) => Math.max(Math.min(min, value), Math.round(value * LIGHT_VOLUME));
  // Semaine de récupération prévue par le plan : 40 % de volume en moins que la
  // semaine de charge qui la précède (au moins une série, une minute, un tour).
  const RECOVERY_VOLUME = 0.6;
  const recover = (value) => Math.max(1, Math.round(value * RECOVERY_VOLUME));
  // Premier jour de la semaine suivante, pour changer de volume. Un plan daté
  // garde son dosage sur sa dernière semaine (test, course).
  const nextWeekStart = ({ start, current, weeks, end }) =>
    start && (!end || current + 1 < weeks - 1) ? Log.addDaysISO(start, 7 * (current + 1)) : null;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const plural = (count, word) => `${count} ${word}${count > 1 ? "s" : ""}`;
  const skippedText = (count) => `${plural(count, "séance")} non effectuée${count > 1 ? "s" : ""}`;
  const localISO = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const todayISO = () => localISO(new Date());
  // Programmes d'entraînement : Nutrition et Mentalité ne fatiguent pas.
  const NAMES = Object.freeze({ physique: "Musculation", sbd: "Force", running: "Course", hyrox: "HYROX", hybrid: "HYROX" });
  const button = (className, text, onClick) => {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  };

  // Où en est le plan : identifiant, semaine en cours et séances prévues par
  // semaine. null tant que la page du programme n'a pas écrit son calendrier.
  function position(program) {
    const active = Log.activeProgram(program);
    const agenda = active?.agenda;
    if (!agenda) return null;
    const weeks = agenda.counts.length;
    if (agenda.end) {
      const elapsed = Math.floor(Log.daysFrom(agenda.start, todayISO()) / 7);
      return { ...agenda, active, weeks, current: Math.min(weeks - 1, Math.max(0, elapsed)), finished: todayISO() > agenda.end };
    }
    // Bloc répété : le bloc en cours se déduit de son départ.
    const cycle = Log.cycle(program, weeks);
    return { ...agenda, active, weeks, plan: cycle.plan, start: cycle.start, current: cycle.current, finished: false };
  }

  // Chiffres d'un groupe de séances. Une séance non effectuée (tout « Non
  // fait ») n'est ni faite ni ratée et son ressenti ne compte pas ; une
  // douleur signalée, elle, compte toujours.
  function summarize(all, planned) {
    const sessions = all.filter(Log.isPerformed);
    const items = sessions.flatMap(Log.goalsOf);
    const feels = sessions.map(Log.effortLevel).filter(Boolean);
    const efforts = sessions.map((session) => session.rpe).filter(Boolean);
    return {
      planned,
      done: sessions.length,
      skipped: all.length - sessions.length,
      success: items.length ? items.filter((item) => item.done).length / items.length : null,
      feel: feels.length ? feels.reduce((sum, value) => sum + value, 0) / feels.length : null,
      felt: feels.length,
      // Effort moyen sur 10 (null si aucune séance n'a cette note).
      rpe: efforts.length ? efforts.reduce((sum, value) => sum + value, 0) / efforts.length : null,
      tooHard: feels.filter((value) => value === 4).length,
      maximal: efforts.filter((value) => value === 10).length,
      pains: all.filter((session) => session.pain).length,
      failed: sessions.filter((session) => Log.sessionVerdict(session) === "ratee").length,
    };
  }
  // Effort moyen affiché : sur 10, ou l'ancien ressenti des séances sans note.
  const effortText = ({ rpe, feel }) =>
    rpe !== null ? `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(rpe)} / 10` : feel === null ? null : FEEL_NAMES[Math.round(feel)];

  // Conseil d'une semaine. `closed` : semaine terminée ; `easyWeek` : semaine
  // déjà légère, qui paraît facile sans que le programme soit trop léger.
  function adviceFor(week, closed, easyWeek) {
    if (week.pains >= 2 || week.tooHard >= 2 || week.failed >= 2 || (week.felt >= 3 && week.feel >= 3)) return "alleger";
    if (!closed) return "encours";
    if (week.planned && week.done < week.planned * 0.7) return "regularite";
    if (!easyWeek && week.felt >= 3 && week.feel <= 1.5) return "facile";
    return "equilibre";
  }

  // Séances de tous les programmes d'entraînement entre deux dates : les mêmes
  // seuils de fatigue, si au moins deux programmes y contribuent. Sinon null.
  function sharedFatigue(from, to) {
    const sessions = Log.list().filter(({ program, date }) => {
      const day = localISO(new Date(date));
      return NAMES[program] && day >= from && day <= to;
    });
    const isSign = (session) => session.pain || Log.effortLevel(session) >= 3 || Log.sessionVerdict(session) === "ratee";
    const programs = Object.keys(NAMES).filter((program) => sessions.some((session) => session.program === program && isSign(session)));
    if (programs.length < 2) return null;
    const summary = summarize(sessions);
    return adviceFor(summary, false) === "alleger" ? { ...summary, programs } : null;
  }

  // Bilan à afficher : la semaine en cours si elle est finie ou si elle montre
  // déjà trop de fatigue, sinon la dernière semaine, sinon la semaine en cours.
  function review(program) {
    const place = position(program);
    if (!place || place.finished) return null;
    const { plan, current, fixed, weeks, active } = place;
    const counts = window.LuxaProgramLoad.plannedCounts(program, place);
    const weekReview = (week, past) => {
      // Fatigue répartie sur plusieurs programmes pendant cette semaine.
      const from = Log.addDaysISO(place.start, 7 * week);
      const shared = sharedFatigue(from, Log.addDaysISO(from, 6));
      const summary = summarize(
        Log.list(program, plan).filter((session) => session.week === week && !Log.isRaceDay(session)),
        counts[week],
      );
      const closed = past || (summary.planned > 0 && summary.done + summary.skipped >= summary.planned);
      const advice = adviceFor(summary, closed, fixed.includes(week) || Log.isLight(active, plan, week));
      return { ...summary, week, closed, ...(advice !== "alleger" && shared ? { advice: "alleger", shared } : { advice }) };
    };
    const now = weekReview(current, false);
    const chosen = now.closed || now.advice === "alleger" || current === 0 ? now : weekReview(current - 1, true);
    const next = chosen.week + 1;
    const exists = next < weeks;
    return {
      ...chosen,
      plan,
      next: exists ? next : null,
      nextFixed: exists && fixed.includes(next),
      nextLight: exists && Log.isLight(active, plan, next),
      answered: Log.isReviewed(active, plan, chosen.week),
      remaining: Math.max(0, now.planned - now.done - now.skipped),
    };
  }

  function reasons(result) {
    const list = [];
    if (result.pains) list.push(`${plural(result.pains, "séance")} avec douleur`);
    if (result.maximal) list.push(`${plural(result.maximal, "séance")} à l'effort maximal`);
    if (result.tooHard > result.maximal) list.push(`${plural(result.tooHard - result.maximal, "séance")} «\u00a0trop dur\u00a0»`);
    if (result.failed) list.push(`${result.failed} séance${result.failed > 1 ? "s ratées" : " ratée"}`);
    if (!list.length) list.push(`effort moyen : ${effortText(result)}`);
    return list.join(", ");
  }

  function adviceText(result) {
    const next = result.next === null ? null : result.next + 1;
    if (result.advice === "alleger") {
      const why = result.shared
        ? `Tu accumules de la fatigue, tous programmes confondus (${result.shared.programs.map((program) => NAMES[program]).join(" et ")}) : ${reasons(result.shared)}.`
        : `Tu accumules de la fatigue : ${reasons(result)}.`;
      if (next === null) return `${why} Prends un ou deux jours de repos en plus avant la suite.`;
      if (result.nextFixed) return `${why} La semaine ${next} a déjà son propre dosage (semaine allégée, simulation, affûtage ou test) : suis-la sans rien ajouter.`;
      if (result.nextLight) return `${why} La semaine ${next} est allégée : environ 25 % de volume en moins, mêmes charges et mêmes allures.`;
      if (result.answered) return `${why} Tu as choisi de garder le programme : coupe une séance si la fatigue continue.`;
      return `${why} Conseil : allège la semaine ${next}, avec environ 25 % de volume en moins, mêmes charges et mêmes allures.`;
    }
    if (result.advice === "encours") {
      return result.done + result.skipped
        ? `Semaine en cours : encore ${plural(result.remaining, "séance")} à valider. Le bilan complet arrive à la fin de la semaine.`
        : "Valide ta première séance, avec ton effort sur 10 : ton bilan se construit à partir de là.";
    }
    if (result.advice === "regularite") {
      return `${result.done ? "Il manque des séances" : `Aucune séance ${result.skipped ? "effectuée" : "validée"}`} sur cette semaine. N'essaie pas de tout rattraper : reprends le programme là où il en est. Si cela se répète, choisis un programme avec moins de séances.`;
    }
    if (result.advice === "facile") return "Tu as de la marge : les charges et les allures montent un peu plus vite sur les prochaines séances.";
    return "Semaine bien menée : continue comme prévu.";
  }

  const PAIN_TEXT = "Douleur signalée : évite le mouvement concerné et indique-la dans ton profil pour remplacer les exercices. Si elle dure ou s'aggrave, consulte un médecin ou un kiné.";

  // Conseil seul, pour le bilan de la semaine de la Progression
  // (js/week-review.js). null si le plan est terminé ou inconnu.
  function advice(program) {
    const result = review(program);
    return result && { kind: result.advice, week: result.week, text: adviceText(result), pain: result.pains ? PAIN_TEXT : null };
  }

  // Bilan d'un programme : chiffres, conseil et choix. Utilisé sur la page du
  // programme et sur l'accueil membre. null si le plan est terminé ou inconnu.
  function feedback(program, headingLevel = "h3") {
    const result = review(program);
    if (!result) return null;
    const box = el("section", `coach-box is-${result.advice}`);
    const title = el(headingLevel, "coach-box-title", `Bilan de la semaine ${result.week + 1}`);
    title.id = `coach-box-${program}`;
    title.tabIndex = -1;
    box.setAttribute("aria-labelledby", title.id);
    const facts = [`${result.done} séance${result.done > 1 ? "s" : ""} sur ${result.planned}`];
    if (result.skipped) facts.push(skippedText(result.skipped));
    if (result.success !== null) facts.push(`${Math.round(result.success * 100)} % des objectifs atteints`);
    if (result.feel !== null) facts.push(`effort moyen : ${effortText(result)}`);
    box.append(title, el("p", "coach-box-facts", facts.join(" · ")), el("p", "coach-box-advice", adviceText(result)));
    if (result.pains) {
      box.append(el("p", "coach-box-pain", PAIN_TEXT));
    }

    // Le programme est recalculé par luxafit:trainingchange : le focus
    // revient sur le bilan reconstruit, et le choix est annoncé.
    const after = (message) => {
      window.LuxaSessionTracker?.announce(message);
      document.getElementById(title.id)?.focus();
    };
    const actions = el("div", "struggle-box-actions");
    if (result.nextLight) {
      actions.append(
        button("btn btn-outline", `Remettre la semaine ${result.next + 1} à son volume normal`, () => {
          Log.restoreWeek(program, result.plan, result.next);
          after(`Semaine ${result.next + 1} remise à son volume normal.`);
        }),
      );
    } else if (result.advice === "alleger" && result.next !== null && !result.nextFixed && !result.answered) {
      actions.append(
        button("btn btn-primary", `Alléger la semaine ${result.next + 1}`, () => {
          Log.answerReview(program, result.plan, result.week, result.next);
          after(`Semaine ${result.next + 1} allégée.`);
        }),
        button("btn btn-outline", "Garder le programme", () => {
          Log.answerReview(program, result.plan, result.week);
          after("Programme gardé tel quel.");
        }),
      );
    }
    if (actions.childElementCount) box.append(actions);
    return box;
  }

  // ---- Séances manquées -------------------------------------------------------
  // Les 3 derniers jours seulement. Une séance dure se rattrape au plus deux
  // jours après, un jour sans séance, et jamais la veille d'une séance dure.
  function missedSessions(program, plan, all, since) {
    const today = todayISO();
    // Jour de congé : séance annulée, rien à rattraper ni ce jour-là.
    const { isOff } = window.LuxaProgramRhythm;
    const sessions = all.filter(({ date }) => !isOff(date));
    // Une séance notée « Non effectuée » reste une séance manquée.
    const recorded = new Map(Log.list(program, plan).map((session) => [`${session.week}|${session.day}`, Log.isPerformed(session)]));
    const missed = sessions
      .filter(({ week, day, date }) => date && date < today && date >= since && Log.daysFrom(date, today) <= 3 && !recorded.get(`${week}|${day}`))
      .map((session) => ({ ...session, skipped: recorded.has(`${session.week}|${session.day}`) }))
      .sort((a, b) => b.date.localeCompare(a.date));
    const on = (date) => sessions.filter((session) => session.date === date);
    // Les séances des autres programmes comptent aussi (js/program-load.js).
    const tomorrow = Log.addDaysISO(today, 1);
    const others = window.LuxaProgramLoad.entries({ from: today, to: tomorrow }).filter((entry) => entry.program !== program);
    const freeToday =
      !isOff(today) &&
      !on(today).length &&
      !on(tomorrow).some((session) => session.hard) &&
      !others.some((entry) => entry.date === today || entry.load !== "f");
    let used = false;
    return missed.map((session) => {
      if (!session.hard) return { ...session, advice: "laisse-la, une séance facile ne se rattrape pas." };
      if (!used && freeToday && Log.daysFrom(session.date, today) <= 2) {
        used = true;
        return { ...session, advice: "tu peux la faire aujourd'hui, tu n'as rien de prévu et demain n'est pas un jour dur." };
      }
      return { ...session, advice: "laisse-la, deux grosses séances trop proches fatiguent plus qu'elles ne font progresser." };
    });
  }

  function missedBox(missed) {
    const box = el("section", "coach-box is-regularite");
    const kind = missed.some((session) => session.skipped) ? "manquée" : "non validée";
    const title = el("h3", "coach-box-title", missed.length > 1 ? `Séances ${kind}s` : `Séance ${kind}`);
    title.id = "coach-box-missed";
    box.setAttribute("aria-labelledby", title.id);
    const list = el("ul", "coach-box-list");
    missed.forEach((session) => {
      const item = el("li");
      item.append(el("strong", "", `${Log.formatSessionDate(session.date)} · ${session.title}`), `${session.skipped ? " (non effectuée)" : ""} : ${session.advice}`);
      list.append(item);
    });
    box.append(title, list, el("p", "", "Si tu l'as faite, valide-la dans sa semaine : elle compte pour ton suivi."));
    return box;
  }

  // ---- Changement de rang -------------------------------------------------------
  // Le volume du nouveau rang s'applique à partir de la semaine suivante, sans
  // toucher aux séances déjà faites ni à l'objectif.
  function rankBox(program, active, rank) {
    const member = rank.member;
    const settings = active.settings;
    const planned = settings.nextRank ?? settings.rank ?? null;
    if (!member || !rank.from || settings.rankKept === member) return null;
    if (planned && RANK_KEYS.indexOf(member) <= RANK_KEYS.indexOf(planned)) return null;
    const name = window.luxaFitPerformance?.getRankName?.(member) ?? member;
    const box = el("section", "coach-box is-facile");
    const title = el("h3", "coach-box-title", planned ? `Tu es passé au rang ${name}` : `Ton rang : ${name}`);
    title.id = "coach-box-rank";
    box.setAttribute("aria-labelledby", title.id);
    const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" }).format(new Date(`${rank.from}T12:00:00`));
    const actions = el("div", "struggle-box-actions");
    actions.append(
      button("btn btn-primary", `Passer au volume ${name}`, () => {
        const started = settings.nextRank && settings.rankFrom <= todayISO();
        Log.updateSettings(program, { ...(started ? { rank: settings.nextRank } : {}), nextRank: member, rankFrom: rank.from });
        window.LuxaSessionTracker?.announce(`Volume ${name} à partir de la semaine prochaine.`);
        document.getElementById(`coach-box-${program}`)?.focus();
      }),
      button("btn btn-outline", "Garder mon volume", () => {
        Log.updateSettings(program, { rankKept: member });
        window.LuxaSessionTracker?.announce("Volume inchangé.");
        document.getElementById(`coach-box-${program}`)?.focus();
      }),
    );
    box.append(
      title,
      el(
        "p",
        "",
        planned
          ? `Ton programme est dosé pour un rang plus bas. Tu peux passer au volume ${name} à partir du ${day}, sans l'abandonner : ton objectif et tes séances validées sont gardés.`
          : `Ton programme a été validé avant le dosage selon le rang. Tu peux passer au volume ${name} à partir du ${day}, sans l'abandonner : ton objectif et tes séances validées sont gardés.`,
      ),
      actions,
    );
    return box;
  }

  // Difficulté des séances de chaque semaine, jour par jour. Hybride : deux
  // numéros de séance (`day`) par jour.
  function loadsOf(program, counts, sessions) {
    return counts.map((_, week) => {
      const days = new Map();
      sessions
        .filter((session) => session.week === week)
        .forEach(({ day, hard, load = hard ? "j" : "f" }) => {
          const key = program === "hybrid" ? Math.floor(day / 2) : day;
          days.set(key, `${days.get(key) ?? ""}${load}`);
        });
      return [...days.values()].join(" ");
    });
  }

  // Bloc placé en tête d'un programme.
  //   agenda : { plan, start, end, counts, fixed } (voir LuxaTrainingLog.saveAgenda)
  //   sessions : [{ week, day, date, title, hard, load }] de tout le plan ;
  //   load (facultatif) : « j », « d » ou « f » (voir js/program-load.js)
  //   rank : { member, from } rang actuel du membre et premier jour de la
  //   semaine suivante (null s'il n'y en a pas)
  function render({ program, agenda, sessions, rank }) {
    Log.saveAgenda(program, { ...agenda, loads: loadsOf(program, agenda.counts, sessions) });
    const wrap = el("div", "coach-boxes");
    const active = Log.activeProgram(program);
    if (!active) return wrap;
    const main = feedback(program);
    if (main) wrap.append(main);
    const missed = missedSessions(program, agenda.plan, sessions, active.since);
    if (missed.length) wrap.append(missedBox(missed));
    // Pas de volume en plus quand le bilan conseille de lever le pied.
    const change = rank && review(program)?.advice !== "alleger" ? rankBox(program, active, rank) : null;
    if (change) wrap.append(change);
    const together = window.LuxaProgramLoad.box();
    if (together) wrap.append(together);
    return wrap;
  }

  window.LuxaProgramCoach = Object.freeze({ NAMES, LIGHT_VOLUME, lighten, RECOVERY_VOLUME, recover, nextWeekStart, position, summarize, effortText, review, advice, feedback, render });
})();
