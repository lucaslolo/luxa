// Page « Classements » (classements.html) : première visite, vue d'ensemble avec le
// podium des membres (js/ranking-podium.js), détail d'une discipline, seuils et
// historique. Les records du Dashboard y entrent tout seuls (js/ranking-dashboard.js).
// L'écran vient de l'ancre (#course, #force, #hyrox, #historique, #seuils). Tout est
// relu et recalculé à chaque changement ; les fenêtres sont dans js/ranking-form.js,
// les textes et les briques communes dans js/ranking-view.js. Écrans : docs/
// superpowers/specs/2026-12-21-classements/k2/user-interface.md.
(() => {
  const zone = document.querySelector("[data-ranking-view]");
  if (!zone) return;
  const View = window.LuxaRankingView;
  const Hyrox = window.LuxaRankingHyrox;
  const Form = window.LuxaRankingForm;
  const Podium = window.LuxaRankingPodium;
  const Proofs = window.LuxaRankingProofs;
  const Dashboard = window.LuxaRankingDashboard;
  const Engine = window.LuxaRankingEngine;
  const { RANKS, EVENTS } = window.LuxaRankingReference;
  const { el, button, badge, progress, facts, DISCIPLINES, EVENT_NAMES, CATEGORIES } = View;

  const title = document.querySelector("[data-ranking-title]");
  const lead = document.querySelector("[data-ranking-lead]");
  const heroActions = document.querySelector("[data-ranking-actions]");
  const notices = document.querySelector("[data-ranking-notices]");
  const status = document.querySelector("[data-ranking-status]");
  const visitorZone = document.querySelector("[data-ranking-visitor]");
  const HOME = { title: title.textContent, lead: lead.textContent };

  // ---- Briques de la page ----------------------------------------------------
  // `key` : retrouve le bouton après un nouvel affichage, pour garder le focus.
  function action(text, className, key, onClick, name) {
    const node = button(text, className, onClick);
    node.dataset.focusKey = key;
    if (name) node.setAttribute("aria-label", name);
    return node;
  }
  function link(text, href, { name, className, key = href } = {}) {
    const node = View.link(text, href, className);
    node.dataset.focusKey = key;
    if (name) node.setAttribute("aria-label", name);
    return node;
  }
  const back = () => link("← Classements", "#classements");
  function row(className, ...nodes) {
    const node = el("div", className);
    node.append(...nodes.filter(Boolean));
    return node;
  }
  function notice(text, ...actions) {
    const node = el("div", "ranking-notice");
    node.append(el("p", "", text), ...actions);
    return node;
  }
  // Bloc repliable qui reste ouvert quand la page se met à jour.
  const opened = new Set();
  function disclosure(key, summary, className) {
    const node = el("details", className);
    node.open = opened.has(key);
    node.addEventListener("toggle", () => (node.open ? opened.add(key) : opened.delete(key)));
    const head = el("summary");
    head.dataset.focusKey = key;
    head.append(...[summary].flat());
    node.append(head);
    return node;
  }
  const rankText = (rank, text) => el("strong", rank ? `ranking-rank rank-${rank}` : "ranking-rank is-plain", text);
  // Un record se note dans le Dashboard, et nulle part ailleurs.
  const RECORDS = "dashboard.html#saisie";
  const recordLink = (event) =>
    link(`${window.luxaFitPerformance.getAmount(event) === null ? "Ajouter" : "Mettre à jour"} mon ${View.inSentence(event)}`, RECORDS, {
      className: "btn btn-outline",
      key: `add-${event}`,
    });
  const isUnread = (entry) => entry.isAlive && entry.reasons[0] === "needs-confirmation";
  const waitingEntry = (data, event) => data.performances.find((entry) => entry.row.event === event && isUnread(entry));

  // ---- Première visite -------------------------------------------------------
  // Les records du Dashboard entrent tout seuls (js/ranking-dashboard.js). Cet écran
  // ne s'affiche que s'il manque le profil, ou une catégorie que le profil ne dit pas.
  function firstVisit() {
    const ranks = el("ul", "ranking-ladder");
    RANKS.forEach((rank) => {
      const item = el("li", `rank-${rank}`);
      item.append(badge("strength", rank, "definitif"), el("span", "", View.rankName(rank)));
      ranks.append(item);
    });
    const steps = el("div", "ranking-first");
    steps.append(ranks, window.LuxaAthleteProfile.load().saved ? categoryStep() : profileStep());
    return {
      title: "Où en es-tu vraiment ?",
      lead: "Tes records de « Mes données », comparés à des repères de ton âge et de ta catégorie. Six rangs, de Bronze à Chad.",
      nodes: [steps, ...Proofs.around(Podium.section()), footnote()],
    };
  }
  function profileStep() {
    const node = el("section", "ranking-choice");
    node.append(
      el("h2", "", "Commence par ton profil"),
      el("p", "ranking-help", "Ton âge et ton poids servent à choisir tes repères. Ensuite, tes classements se remplissent tout seuls avec les records de « Mes données »."),
      row("ranking-buttons", link("Compléter mon profil", "dashboard.html#profil", { className: "btn btn-primary" })),
    );
    return node;
  }
  function categoryStep() {
    let chosen = null;
    const line = Form.errorLine();
    const category = Form.pills("À quels repères te comparer ?", Object.entries(CATEGORIES), {
      help: "Les seuils sont différents pour chaque catégorie. Choisis bien : tu ne pourras plus en changer.",
      onChange: (value) => {
        chosen = value;
        line.textContent = "";
      },
    });
    category.node.append(
      row(
        "ranking-buttons",
        button("Voir mes classements", "btn btn-primary", () => {
          if (chosen) return Form.save({ choices: [Form.categoryChoice(chosen)] }, line);
          category.error.textContent = "Choisis une catégorie pour commencer.";
          category.focus();
        }),
      ),
      line,
    );
    return category.node;
  }

  const footnote = () =>
    el(
      "p",
      "ranking-footnote",
      "Tes classements comparent tes performances. Tes niveaux d'entraînement règlent tes programmes. Ils peuvent être différents.",
    );

  // ---- Classement d'une discipline -------------------------------------------
  // Badge, rang, étiquette et explication : la carte et le détail l'affichent.
  function summaryOf(data, discipline) {
    const head = View.headline(data, discipline);
    const words = el("div", "ranking-summary-text");
    words.append(rankText(head.rank, head.title));
    if (head.pill) words.append(el("span", "ranking-tag", head.pill));
    if (head.note) words.append(el("span", "ranking-note", head.note));
    const nodes = [row("ranking-summary", badge(discipline, head.rank, head.kind), words)];
    if (head.level !== undefined && head.kind !== "tendance")
      nodes.push(progress(head, `Progression en ${DISCIPLINES[discipline]}`), row("ranking-meter-text", el("span", "", head.text), el("span", "", View.progressText(head))));
    else if (head.text) nodes.push(el("p", "ranking-text", head.text));
    if (head.kind === "attente" || head.isWaiting) nodes.push(el("p", "ranking-text", waitingText()));
    return nodes;
  }
  const waitingText = () =>
    window.LuxaAccount.getState().validationFailed || !navigator.onLine
      ? "Validation impossible pour l'instant. Ta performance est gardée."
      : "En attente de validation. Ton résultat sera recalculé dès que possible.";

  function eventRow(data, event) {
    const { standing } = data.disciplines[View.disciplineOf(event)];
    const result = View.presentEvent(data, event);
    const item = el("li");
    const source = result && data.performances.find((entry) => entry.row.id === result.performance);
    item.append(el("span", "", EVENT_NAMES[event]), el("span", "ranking-event-mark", source ? View.formatMark(source.row) : ""));
    if (result) item.append(el("span", result.rank ? `ranking-event-rank rank-${result.rank}` : "ranking-event-rank", result.rank ? View.rankName(result.rank) : "Sous Bronze"));
    else item.append(el("span", "ranking-event-rank", View.shortReason(standing.events[event]?.reason ?? "no-performance")));
    return item;
  }

  // Rang de « Mes niveaux d'entraînement » (Mes données), s'il diffère de celui
  // d'ici : les deux échelles ont les mêmes noms et les mêmes badges.
  function otherRank(data, discipline) {
    const Performance = window.luxaFitPerformance;
    const { rank } = View.headline(data, discipline);
    if (!rank) return null;
    const amounts = Object.fromEntries(EVENTS[discipline].map((event) => [event, Performance.getAmount(event)]));
    const other = Performance.getObtainedRanks(amounts)[discipline].at(-1)?.key ?? null;
    return other === rank ? null : other;
  }

  function card(data, discipline) {
    const { standing } = data.disciplines[discipline];
    const node = el("article", "ranking-card");
    node.dataset.rankingCard = discipline;
    node.append(el("h2", "ranking-card-name", DISCIPLINES[discipline]), ...summaryOf(data, discipline));
    const other = otherRank(data, discipline);
    if (other) node.append(el("p", "ranking-text ranking-other", `${window.luxaFitPerformance.getRankName(other)} dans « Mes données » : ce n'est pas la même échelle.`));
    const slug = SLUGS[discipline];
    const foot = row("ranking-card-foot");
    if (standing.required.length && standing.status !== "none") {
      const list = el("ul", "ranking-events");
      list.append(...standing.required.map((event) => eventRow(data, event)));
      node.append(list);
    }
    const unread = EVENTS[discipline].map((event) => waitingEntry(data, event)).find(Boolean);
    const absent = standing.missing.find((event) => standing.events[event].reason === "no-performance");
    if (unread) foot.append(action(`Relire mon ${View.inSentence(unread.row.event)}`, "btn btn-outline", `review-${discipline}`, () => Form.openConfirm(unread)));
    else if (discipline === "running" && !data.distances.length && data.performances.some(({ row: line, isAlive }) => isAlive && line.discipline === discipline))
      foot.append(action("Choisir mes distances", "btn btn-outline", "distances", Form.openDistances));
    else if (absent) foot.append(recordLink(absent));
    else if (standing.status === "none") foot.append(recordLink(discipline === "running" ? (data.distances[0] ?? "fiveKm") : EVENTS[discipline][0]));
    foot.append(link("Voir le détail", `#${slug}`, { name: `Voir le détail : ${DISCIPLINES[discipline]}` }));
    node.append(foot);
    return node;
  }
  // HYROX n'a aucun référentiel : des temps, jamais un rang.
  function hyroxCard(data) {
    const node = el("article", "ranking-card");
    node.dataset.rankingCard = "hyrox";
    const words = el("div", "ranking-summary-text");
    words.append(rankText(null, "Pas encore de rang"), el("span", "ranking-tag", "Référentiel indisponible"));
    node.append(el("h2", "ranking-card-name", DISCIPLINES.hyrox), row("ranking-summary", badge("hyrox", null, null), words));
    const series = Hyrox.summaryOf(data);
    const race = Hyrox.raceRecords();
    if (series.length) {
      const list = el("ul", "ranking-events is-pairs");
      series.forEach(([name, count]) => {
        const item = el("li");
        item.append(el("span", "", name), el("span", "ranking-event-mark", count));
        list.append(item);
      });
      node.append(list);
    } else if (race.length) {
      const list = el("ul", "ranking-events is-pairs");
      race.forEach(({ event, value }) => {
        const item = el("li");
        item.append(el("span", "", EVENT_NAMES[event]), el("span", "ranking-event-mark", View.formatTime(value)));
        list.append(item);
      });
      node.append(el("p", "ranking-text", "Ta course, reprise de « Mes données »."), list);
    } else node.append(el("p", "ranking-text", "Ajoute les temps de ta course dans « Mes données » : ils s'affichent ici tout seuls."));
    const unread = data.performances.find((entry) => isUnread(entry) && entry.row.discipline === "hyrox");
    const foot = row("ranking-card-foot");
    if (unread) foot.append(action(`Relire mon temps : ${EVENT_NAMES[unread.row.event]}`, "btn btn-outline", "review-hyrox", () => Form.openConfirm(unread)));
    else if (!series.length && !race.length) foot.append(link("Ajouter ma course", "dashboard.html#hyrox-performance", { className: "btn btn-outline" }));
    foot.append(link(series.length ? "Voir mes temps" : "Pourquoi ?", "#hyrox", { name: series.length ? "Voir mes temps HYROX" : "Pourquoi HYROX n'a pas encore de rang" }));
    node.append(foot);
    return node;
  }

  const isCandidate = (data) => View.RANKED.some((key) => (data.disciplines[key].standing.state ?? View.offeredVersion(key).state) !== "official");

  function overview(data) {
    const cards = row("ranking-cards", card(data, "strength"), card(data, "running"), hyroxCard(data));
    const more = el("nav", "ranking-links");
    more.setAttribute("aria-label", "Classements");
    more.append(link("Mon historique", "#historique"), link("Seuils et conditions", "#seuils"));
    const why = el("p", "ranking-text");
    if (isCandidate(data))
      why.append(
        el("strong", "", "Pourquoi « indicatif » ? "),
        "Ces seuils sont encore en cours de vérification. Tes performances sont gardées et tes rangs seront recalculés quand ils seront définitifs.",
      );
    const settings = row(
      "ranking-setting",
      el("span", "", `Catégorie de référence : ${CATEGORIES[data.category]}`),
      Form.canChangeCategory() ? action("Changer de catégorie", "ranking-link", "category", Form.openCategory) : null,
    );
    return {
      ...HOME,
      actions: [link("Mettre à jour mes records", RECORDS, { className: "btn btn-primary", key: "records" })],
      nodes: [
        ...versionBoxes(data),
        ...Proofs.around(Podium.section()),
        el("h2", "ranking-own-title", "Mes rangs"),
        el("p", "ranking-text", "Calculés avec les records de « Mes données », sans rien ressaisir."),
        ...(View.RANKED.some((key) => otherRank(data, key))
          ? [
              el(
                "p",
                "ranking-text",
                "Ici, ton rang te compare à des repères de ton âge et de ta catégorie. Dans « Mes données », il règle la difficulté de tes programmes : le même record peut donc donner un autre badge.",
              ),
            ]
          : []),
        cards,
        row("ranking-info", why, more),
        settings,
        footnote(),
      ],
    };
  }

  // ---- Nouvelle version des seuils -------------------------------------------
  const postponed = new Set();
  function versionBoxes(data) {
    return View.RANKED.flatMap((discipline) => {
      const offered = View.newVersion(data, discipline);
      if (!offered || postponed.has(offered.version + offered.state)) return [];
      const { before, after } = Engine.compareVersions(data.facts, discipline, offered.version, data.results);
      const { required, version } = data.disciplines[discipline].standing;
      const isSame = offered.version === version;
      const node = el("section", "ranking-notice ranking-version");
      const heading = el("h2", "", isSame ? `Tes seuils ${DISCIPLINES[discipline]} sont maintenant officiels` : `De nouveaux seuils ${DISCIPLINES[discipline]} sont disponibles (${View.versionLabel(offered.version)})`);
      const table = el("table", "ranking-table");
      const head = el("tr");
      ["", "Actuel", "Nouveau"].forEach((text) => {
        const cell = el(text ? "th" : "td", "", text);
        if (text) cell.scope = "col";
        head.append(cell);
      });
      const line = (name, ...values) => {
        const item = el("tr");
        const label = el("th", "", name);
        label.scope = "row";
        item.append(label, ...values.map((value) => el("td", "", value)));
        return item;
      };
      const body = el("tbody");
      body.append(
        ...required.map((event) => line(EVENT_NAMES[event], eventLabel(before, event), eventLabel(after, event))),
        line("Global", globalLabel(before), globalLabel(after)),
      );
      const top = el("thead");
      top.append(head);
      table.append(top, body);
      const error = Form.errorLine();
      node.append(
        heading,
        el(
          "p",
          "",
          isSame
            ? "Leur vérification est terminée. Applique-les pour obtenir des rangs définitifs. Tes performances ne changent pas."
            : "Les repères ont été recalculés. Tes performances ne changent pas, mais ton rang peut monter ou baisser. Rien ne change tant que tu n'as pas choisi.",
        ),
        table,
        row(
          "ranking-buttons",
          action("Appliquer les nouveaux seuils", "btn btn-primary", `apply-${discipline}`, () =>
            Form.save({ choices: [{ kind: "version", discipline, performance_id: null, value: offered }] }, error),
          ),
          action("Plus tard", "btn btn-outline", `later-${discipline}`, () => {
            postponed.add(offered.version + offered.state);
            update({ force: true });
          }),
        ),
        error,
      );
      return [node];
    });
  }

  // Rang d'une épreuve ou d'un classement, en un mot, pour comparer deux étapes.
  function eventLabel(standing, event) {
    const result = standing?.events?.[event];
    const best = result?.indicative ?? result?.definitive;
    return best ? (best.rank ? View.rankName(best.rank) : "Sous Bronze") : "Non évalué";
  }
  function globalLabel(standing) {
    if (standing?.status === "partial") return "Provisoire";
    const best = standing?.global?.indicative ?? standing?.global?.definitive;
    return best ? (best.rank ? View.rankName(best.rank) : "Sous Bronze") : "Non évalué";
  }

  // ---- Détail d'une discipline -----------------------------------------------
  const VERSION_STATES = { candidate: "en cours de vérification", official: "officielle", superseded: "remplacée" };
  const versionText = (version, state) => `${View.versionLabel(version)}, ${VERSION_STATES[state]}`;

  function detail(discipline) {
    return (data) => {
      const { standing } = data.disciplines[discipline];
      const profile = window.LuxaAthleteProfile.load();
      const targets = Engine.next(standing, profile.saved ? { age: profile.profile.age, bodyWeight: profile.profile.weight } : null);
      const summary = el("section", "ranking-card ranking-detail-summary");
      summary.dataset.rankingCard = discipline;
      summary.setAttribute("aria-label", "Classement actuel");
      summary.append(...summaryOf(data, discipline));
      const version = standing.version ? standing : View.offeredVersion(discipline);
      const settings = row(
        "ranking-setting",
        el("span", "", `Catégorie : ${CATEGORIES[data.category]} · Seuils ${versionText(version.version, version.state)}`),
        Form.canChangeCategory() ? action("Changer de catégorie", "ranking-link", "category", Form.openCategory) : null,
        discipline === "running" ? action("Choisir mes distances", "ranking-link", "distances", Form.openDistances) : null,
        link("Seuils et conditions", "#seuils"),
      );
      const events = row("ranking-detail-events", ...EVENTS[discipline].map((event) => eventBlock(data, event, targets.find((target) => target.event === event))));
      return {
        title: DISCIPLINES[discipline],
        lead: `${discipline === "running" ? "Tes temps, distance par distance." : "Tes charges, mouvement par mouvement."} Les records de « Mes données » y entrent tout seuls.`,
        actions: [
          action("Ajouter une performance", "btn btn-primary", "add", () => Form.openAdd({ event: discipline === "running" ? (data.distances[0] ?? "fiveKm") : "squat" })),
        ],
        nodes: [back(), summary, settings, events, footnote()],
      };
    };
  }

  function eventBlock(data, event, target) {
    const discipline = View.disciplineOf(event);
    const isRunning = discipline === "running";
    const { standing } = data.disciplines[discipline];
    const isActive = !isRunning || data.distances.includes(event);
    const result = View.presentEvent(data, event);
    const source = result && data.performances.find((entry) => entry.row.id === result.performance);
    const own = data.performances.filter((entry) => entry.row.event === event);
    const node = el("section", `ranking-card ranking-event ${isActive ? "" : "is-inactive"}`.trim());
    node.dataset.rankingEvent = event;
    const name = el("h2", "ranking-card-name", EVENT_NAMES[event]);
    name.id = `ranking-event-${event}`;
    node.setAttribute("aria-labelledby", name.id);

    const words = el("div", "ranking-summary-text");
    const reason = standing.events[event]?.reason ?? "no-performance";
    words.append(rankText(result?.rank, result ? (result.rank ? View.rankName(result.rank) : "En route vers Bronze") : View.shortReason(reason)));
    if (!isActive) words.append(el("span", "ranking-tag", "Ne compte pas"));
    else if (result) words.append(el("span", "ranking-tag", View.KINDS[result.kind]));
    if (result?.other?.rank) words.append(el("span", "ranking-note", `${View.rankName(result.other.rank)}, indicatif`));
    node.append(name, row("ranking-summary", badge(discipline, result?.rank ?? null, result?.kind ?? null), words));

    if (source) {
      const at = isRunning ? "" : ` à ${View.formatKg(source.row.body_weight_kg)}`;
      node.append(el("p", "ranking-text", `${View.formatMark(source.row)}${at} · ${View.formatDay(source.row.performed_on)}`));
      node.append(progress(result, `Progression : ${EVENT_NAMES[event]}`));
      node.append(el("p", "ranking-text", targetText(result, target, isRunning)));
      if (result.thresholdStatus !== "confirmed") node.append(el("p", "ranking-text", View.indicativeText("official", result.thresholdStatus)));
    } else if (reason !== "no-performance") {
      node.append(el("p", "ranking-text", reason === "rejected" ? "Tes performances sont gardées, mais aucune ne peut être classée." : View.reasonText(reason, event)));
    }

    const unread = waitingEntry(data, event);
    node.append(
      row(
        "ranking-card-foot",
        unread ? action(`Relire mon ${View.inSentence(event)}`, "btn btn-outline", `review-${event}`, () => Form.openConfirm(unread)) : recordLink(event),
        action("Voir les seuils", "ranking-link", `thresholds-${event}`, () => {
          scale.event = event;
          window.location.hash = "seuils";
        }, `Voir les seuils : ${EVENT_NAMES[event]}`),
      ),
    );
    if (own.length) {
      const list = disclosure(`list-${event}`, `Mes performances (${own.length})`, "ranking-performances");
      list.append(...own.map((entry) => performanceBlock(data, entry)));
      node.append(list);
    }
    return node;
  }

  // Prochain seuil, à l'âge et au poids actuels du membre.
  function targetText(result, target, isRunning) {
    if (!target) return View.progressText(result);
    if (target.alreadyDone)
      return isRunning
        ? `Tu as déjà couru ce temps. Refais-le à ton âge actuel pour passer ${View.rankName(target.rank)}.`
        : `Tu as déjà soulevé cette charge. Refais-la à ton poids actuel pour passer ${View.rankName(target.rank)}.`;
    const now = isRunning ? "à ton âge actuel" : "à ton poids actuel";
    const then = isRunning ? "à l'âge de cette performance" : "au poids de cette performance";
    return `${View.progressText(result)} · ${View.formatTarget(target)} ${target.from === "profile" ? now : then}`;
  }

  const WITHDRAWN = {
    correction: "Retirée : tu l'as corrigée. Elle ne compte plus.",
    [Dashboard.ORIGIN]: "Retirée : ce record a changé dans « Mes données ». Elle ne compte plus.",
  };
  // Reprise toute seule : ce que le membre n'a pas dit est écrit en clair.
  function importedText({ discipline, conditions }) {
    const rules =
      discipline === "running" ? "distance complète, pauses comprises, sur route ou sur piste" : "mouvement complet, barre droite, sans matériel d'assistance";
    return `Reprise de « Mes données »${conditions.dated ? "" : ", à la date de la reprise"}. Conditions supposées : ${rules}. Si ce n'est pas le cas, retire-la.`;
  }

  // Une performance, avec tout ce qui a été gardé et pourquoi elle compte ou non.
  function performanceBlock(data, entry) {
    const { row: line, assessment, withdrawal, reasons } = entry;
    const isLocal = Boolean(line.refused || line.erased);
    const isStation = line.discipline === "hyrox";
    const state = line.refused
      ? "Refusée"
      : line.erased
        ? "Effacée"
        : withdrawal
          ? "Retirée"
          : reasons.length
            ? View.shortReason(reasons[0])
            : isStation
              ? ""
              : assessment?.rank
                ? View.rankName(assessment.rank)
                : assessment?.level == null
                  ? "En attente"
                  : "Sous Bronze";
    const isRanked = !isLocal && !withdrawal && !reasons.length && Boolean(assessment?.rank);
    const node = disclosure(
      `performance-${line.id}`,
      [
        el("span", "ranking-performance-mark", View.formatMark(line)),
        el("span", "", View.formatDay(line.performed_on)),
        el("span", isRanked ? `ranking-event-rank rank-${assessment.rank}` : "ranking-event-rank", state),
      ],
      `ranking-performance ${entry.isAlive ? "" : "is-withdrawn"}`.trim(),
    );
    node.dataset.rankingPerformance = line.id;

    const texts = [];
    const isImported = Dashboard.isImported(line);
    if (isImported) texts.push(importedText(line));
    if (withdrawal) texts.push(WITHDRAWN[withdrawal.reason] ?? View.REASONS.withdrawn);
    else if (!isLocal) texts.push(...reasons.map((reason) => View.reasonText(reason, line.event)));
    if (!withdrawal && assessment?.control === "confirmed") texts.push("Confirmée par toi.");
    texts.push(View.syncText(entry, window.LuxaAccount.getState().validationFailed));
    node.append(
      ...texts.map((text) => el("p", "ranking-text", text)),
      facts([
        ["Âge ce jour-là", `${line.age} ans`],
        ["Poids ce jour-là", line.body_weight_kg == null ? null : View.formatKg(line.body_weight_kg)],
        ["Catégorie", CATEGORIES[line.category]],
        ["Répétitions", line.conditions.reps && !isImported ? String(line.conditions.reps) : null],
        ...(isStation ? Hyrox.factsOf(line) : []),
        ["Part de la référence", assessment?.p == null ? null : `${(Math.floor(assessment.p * 10) / 10).toLocaleString("fr-FR")} %`],
        ["Seuils", assessment?.version ? versionText(assessment.version, assessment.state) : null],
        ["Preuve", View.proof(line.proof)],
      ]),
    );
    const buttons = row("ranking-buttons");
    if (isLocal)
      buttons.append(action("Retirer de cet appareil", "btn btn-outline", `discard-${line.id}`, () => window.LuxaRankingStore.discard(line.id)));
    else if (!withdrawal) {
      if (reasons[0] === "needs-confirmation") buttons.append(action("Relire", "btn btn-outline", `confirm-${line.id}`, () => Form.openConfirm(entry)));
      buttons.append(
        action("Corriger", "btn btn-outline", `correct-${line.id}`, () => Form.openAdd({ replaces: entry })),
        action("Retirer", "btn btn-outline", `withdraw-${line.id}`, () => Form.openWithdraw(entry)),
      );
    }
    node.append(buttons);
    return node;
  }

  // ---- HYROX -----------------------------------------------------------------
  // Contexte et division affichés, jamais mélangés. Un nouveau temps montre
  // l'onglet où il a été gardé ; ensuite, le choix du membre est respecté.
  const place = { context: "isolated", division: "open", latest: null };
  function followLatest(data) {
    const latest = data.performances
      .map(({ row: line }) => line)
      .filter((line) => line.discipline === "hyrox")
      .reduce((last, line) => (last && last.noted_at >= line.noted_at ? last : line), null);
    if (latest && latest.id !== place.latest) Object.assign(place, { context: latest.context, division: latest.division, latest: latest.id });
  }
  const showPlace = (values) => {
    Object.assign(place, values);
    update({ force: true });
  };

  function contextTabs() {
    const list = row("ranking-tabs");
    list.setAttribute("role", "tablist");
    list.setAttribute("aria-label", "Contexte");
    const keys = Object.keys(Hyrox.TABS);
    list.append(
      ...keys.map((key) => {
        const isShown = key === place.context;
        const tab = action(Hyrox.TABS[key], "ranking-tab", `tab-${key}`, () => showPlace({ context: key }));
        tab.id = `ranking-tab-${key}`;
        tab.tabIndex = isShown ? 0 : -1;
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", String(isShown));
        if (isShown) tab.setAttribute("aria-controls", "ranking-panel");
        return tab;
      }),
    );
    // Deux onglets : chaque flèche mène à l'autre.
    list.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const other = keys.find((key) => key !== place.context);
      list.querySelector(`#ranking-tab-${other}`).focus();
      showPlace({ context: other });
    });
    return list;
  }
  function divisionSwitch(data) {
    const group = row("ranking-tabs");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "Division");
    group.append(
      ...Object.keys(Hyrox.DIVISIONS).map((key) => {
        const node = action(Hyrox.divisionName(data.category, key), "ranking-tab", `division-${key}`, () => showPlace({ division: key }));
        node.setAttribute("aria-pressed", String(key === place.division));
        return node;
      }),
    );
    return group;
  }

  function hyrox(data) {
    const why = el("section", "ranking-card");
    why.append(
      el("h2", "ranking-card-name", "Pas encore de rang"),
      el("p", "ranking-text", "Nous n'avons pas encore de données assez fiables, et autorisées, pour classer chaque station. Tes temps sont gardés, et tu suis leur évolution."),
      el("p", "ranking-text", "Seuls des temps faits dans les mêmes conditions sont comparés : même contexte, même division, même charge et, pour un sled isolé, même matériel et même sol."),
    );
    const screen = { title: DISCIPLINES.hyrox, lead: "Tes temps, station par station, sans rang pour l'instant.", nodes: [back(), why, footnote()] };
    // Sans catégorie, rien ne peut être enregistré : la première visite la demande.
    if (!data.category) {
      why.append(row("ranking-buttons", link("Choisir ma catégorie", "#classements")));
      return screen;
    }

    followLatest(data);
    const where = { context: place.context, division: place.division };
    const has = (event) => data.performances.some(({ row: line }) => line.event === event && Hyrox.belongs(line, where));
    const [done, absent] = [Hyrox.STATIONS.filter(has), Hyrox.STATIONS.filter((event) => !has(event))];
    const panel = el("div", "ranking-panel");
    panel.id = "ranking-panel";
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", `ranking-tab-${where.context}`);
    panel.append(divisionSwitch(data));
    if (done.length) panel.append(row("ranking-detail-events", ...done.map((event) => stationBlock(data, event, where))));
    const hasRace = Hyrox.raceRecords().length > 0;
    const title = done.length ? "Sans temps pour l'instant" : hasRace ? "Aucun temps daté pour l'instant" : "Aucun temps pour l'instant";
    if (absent.length) panel.append(absentStations(absent, where, title));
    return {
      ...screen,
      actions: [action("Ajouter un temps", "btn btn-primary", "add", () => Form.openAdd({ event: absent[0] ?? Hyrox.STATIONS[0], place: where }))],
      nodes: [back(), ...(hasRace ? [raceNote()] : []), contextTabs(), panel, why, footnote()],
    };
  }

  // Le Dashboard garde une course sans sa date : elle ne peut pas entrer seule dans une
  // évolution, et rien n'est inventé.
  function raceNote() {
    const node = el("section", "ranking-card");
    node.append(
      el("p", "ranking-text", "Les temps de ta course sont déjà repris de « Mes données ». Pour suivre aussi leur évolution d'une course à l'autre, il manque sa date."),
      row("ranking-buttons", action("Dater ma course", "btn btn-outline", "race", Form.openRecords)),
    );
    return node;
  }

  function absentStations(events, where, title) {
    const node = el("section", "ranking-card");
    const list = el("ul", "ranking-records");
    events.forEach((event) => {
      const item = el("li");
      const words = el("div");
      words.append(el("strong", "", EVENT_NAMES[event]), el("span", "ranking-help", Hyrox.MEASURES[event]));
      item.append(words, action("Ajouter", "btn btn-outline", `add-${event}`, () => Form.openAdd({ event, place: where }), `Ajouter un temps : ${EVENT_NAMES[event]}`));
      list.append(item);
    });
    node.append(el("h2", "ranking-card-name", title), list);
    return node;
  }

  function stationBlock(data, event, where) {
    const own = data.performances.filter(({ row: line }) => line.event === event && Hyrox.belongs(line, where));
    const node = el("section", "ranking-card ranking-event");
    node.dataset.rankingEvent = event;
    const name = el("h2", "ranking-card-name", EVENT_NAMES[event]);
    name.id = `ranking-event-${event}`;
    node.setAttribute("aria-labelledby", name.id);
    node.append(row("ranking-station-head", name, el("span", "ranking-note", Hyrox.MEASURES[event])));

    const series = Hyrox.seriesOf(data, event, where);
    node.append(...series.map(seriesBlock));
    if (!series.length) node.append(el("p", "ranking-text", "Aucun temps dans ton évolution. Ouvre tes temps pour voir pourquoi."));

    const unread = waitingEntry(data, event);
    const isHere = unread && Hyrox.belongs(unread.row, where);
    node.append(
      row(
        "ranking-card-foot",
        isHere
          ? action("Relire ce temps", "btn btn-outline", `review-${event}`, () => Form.openConfirm(unread), `Relire ce temps : ${EVENT_NAMES[event]}`)
          : action("Ajouter un temps", "btn btn-outline", `add-${event}`, () => Form.openAdd({ event, place: where }), `Ajouter un temps : ${EVENT_NAMES[event]}`),
      ),
    );
    const list = disclosure(`list-${event}-${where.context}-${where.division}`, `Mes temps (${own.length})`, "ranking-performances");
    list.append(...own.map((entry) => performanceBlock(data, entry)));
    node.append(list);
    return node;
  }

  // Une série : même charge et même matériel. Son meilleur temps, puis sa courbe.
  function seriesBlock({ rows, best, setup }) {
    const node = el("div", "ranking-series");
    if (setup) node.append(el("p", "ranking-text", setup));
    node.append(el("strong", "ranking-time", View.formatMark(best)), el("p", "ranking-text", `${rows.length > 1 ? "Meilleur temps, le" : "Le"} ${View.formatDay(best.performed_on)}`));
    if (rows.length > 1)
      node.append(
        window.LuxaTrainingCharts.chart({
          title: `Évolution : ${EVENT_NAMES[best.event]}${best.conditions.loadKg ? `, ${View.formatKg(best.conditions.loadKg)}` : ""}`,
          points: rows.map((line) => ({ date: `${line.performed_on}T12:00:00`, value: line.seconds })),
          format: View.formatTime,
          lowerIsBetter: true,
          unit: "Temps",
          gainUnit: "s",
        }),
      );
    else node.append(el("p", "ranking-text", "Ajoute un deuxième temps dans les mêmes conditions pour voir ton évolution."));
    return node;
  }

  // ---- Seuils et conditions --------------------------------------------------
  // Situation affichée : celle du profil, modifiable pour comparer.
  const scale = { event: "squat", category: null, age: null, weight: null };
  const THRESHOLD_STATUS = {
    confirmed: ["Confirmé", null],
    provisional: ["Provisoire", "Provisoire : nous avons moins de résultats pour cet âge ou ce poids."],
    "to-confirm": ["À confirmer", "À confirmer : nous manquons de données fiables pour ce seuil."],
  };
  function thresholds(data) {
    const { profile, saved } = window.LuxaAthleteProfile.load();
    const shown = {
      category: scale.category ?? data.category ?? "homme",
      age: scale.age ?? (saved ? profile.age : 30),
      weight: scale.weight ?? (saved ? Math.round(profile.weight * 10) / 10 : 75),
    };
    const result = el("div", "ranking-scale");
    result.setAttribute("aria-live", "polite");

    const select = el("select");
    View.RANKED.forEach((discipline) => {
      const group = el("optgroup");
      group.label = DISCIPLINES[discipline];
      EVENTS[discipline].forEach((event) => group.append(new Option(EVENT_NAMES[event], event, false, event === scale.event)));
      select.append(group);
    });
    const control = (name, input) => {
      const node = el("label", "ranking-field");
      node.append(el("span", "", name), row("ranking-input", input));
      return node;
    };
    const number = (key, min, max, step) => {
      const input = el("input");
      Object.assign(input, { type: "number", min, max, step, value: shown[key], inputMode: "decimal" });
      input.addEventListener("input", () => {
        shown[key] = scale[key] = input.value === "" ? NaN : Number(input.value);
        draw();
      });
      return input;
    };
    const category = Form.pills("Catégorie", Object.entries(CATEGORIES), {
      value: shown.category,
      onChange: (value) => {
        shown.category = scale.category = value;
        draw();
      },
    });
    const weight = control("Poids (kg)", number("weight", 30, 300, 0.1));
    select.addEventListener("change", () => {
      scale.event = select.value;
      draw();
    });

    function draw() {
      const discipline = View.disciplineOf(scale.event);
      const { standing } = data.disciplines[discipline];
      const version = standing.version ? standing : View.offeredVersion(discipline);
      weight.hidden = discipline === "running";
      const steps = Engine.thresholds(scale.event, { category: shown.category, age: shown.age, bodyWeight: shown.weight }, version.version);
      const isOfficial = version.state === "official";
      const intro = el("p", "ranking-text", `Seuils ${versionText(version.version, version.state)}${isOfficial ? "." : " : les rangs restent indicatifs."}`);
      if (steps.reason) {
        const missing = { "invalid-age": "Entre un âge entier.", "invalid-weight": "Entre un poids de corps." }[steps.reason];
        result.replaceChildren(intro, el("p", "ranking-text", missing ?? View.REASONS[steps.reason]));
        return;
      }
      const table = el("table", "ranking-table");
      table.append(el("caption", "visually-hidden", `Seuils : ${EVENT_NAMES[scale.event]}`));
      const head = el("tr");
      ["Rang", discipline === "running" ? "Temps" : "Charge", "Statut"].forEach((text) => {
        const cell = el("th", "", text);
        cell.scope = "col";
        head.append(cell);
      });
      const top = el("thead");
      top.append(head);
      const body = el("tbody");
      steps.forEach((step) => {
        const line = el("tr");
        const name = el("th", `ranking-event-rank rank-${step.rank}`, View.rankName(step.rank));
        name.scope = "row";
        line.append(name, el("td", "ranking-event-mark", View.formatTarget(step)), el("td", "", THRESHOLD_STATUS[step.status][0]));
        body.append(line);
      });
      table.append(top, body);
      const notes = [...new Set(steps.map((step) => THRESHOLD_STATUS[step.status][1]).filter(Boolean))];
      result.replaceChildren(intro, table, ...notes.map((text) => el("p", "ranking-text", text)), ...(discipline === "strength" ? [el("p", "ranking-text", "100 % de la référence correspond au milieu des compétiteurs, pas de tous les pratiquants.")] : []));
    }
    draw();

    const list = (heading, items) => {
      const section = el("section", "ranking-card");
      const ul = el("ul", "ranking-list");
      items.forEach((text) => ul.append(el("li", "", text)));
      section.append(el("h2", "ranking-card-name", heading), ul);
      return section;
    };
    const compare = el("section", "ranking-card");
    compare.append(
      el("h2", "ranking-card-name", "Les six seuils"),
      el("p", "ranking-text", "Change une valeur pour comparer. Rien n'est enregistré."),
      row("ranking-form-row", control("Épreuve", select), control("Âge (ans)", number("age", 14, 99, 1)), weight),
      category.node,
      result,
    );
    return {
      title: "Seuils et conditions",
      lead: "Les repères de chaque rang, pour ton âge et ta catégorie.",
      nodes: [
        back(),
        compare,
        list("Ce qui compte en force", [
          "Une charge réellement soulevée, même sur plusieurs répétitions.",
          "Un mouvement complet, sans aide : hanches sous le genou au squat, arrêt sur la poitrine au bench, barre verrouillée au deadlift.",
          "Une barre droite et des poids libres. La trap bar et la machine guidée ne sont pas classées.",
          "Sans matériel d'assistance. La ceinture et les genouillères souples sont acceptées, pas les sangles.",
        ]),
        list("Ce qui compte en course", [
          "Un temps réellement couru, sur la distance complète et mesurée.",
          "Le temps total, pauses comprises.",
          "Sur route ou sur piste, sans parcours très descendant. Le tapis n'est pas classé.",
        ]),
        list("D'où viennent ces seuils", [
          "Seuils LUXA FIT, calculés à partir de résultats de compétition. Ce ne sont pas des normes officielles.",
          "Un résultat validé a été recalculé par LUXA FIT à partir de ce que tu as déclaré. Ta performance n'est pas vérifiée par une personne.",
          "Force : données OpenPowerlifting. Course : tables d'âge d'Alan Jones.",
        ]),
        footnote(),
      ],
    };
  }

  // ---- Historique ------------------------------------------------------------
  // Lu dans les résultats du serveur, jamais dans l'aperçu.
  const CAUSES = {
    performance: "Performance ajoutée",
    confirmation: "Performance confirmée par toi",
    withdrawal: "Performance retirée",
    correction: "Performance corrigée",
    distances: "Distances de course changées",
    category: "Catégorie de référence changée",
    version: "Nouveaux seuils appliqués",
    recalculation: "Résultat recalculé par LUXA FIT",
    batch: "Plusieurs changements enregistrés ensemble",
  };
  function historySteps(data, discipline) {
    const byId = new Map(data.performances.map((entry) => [entry.row.id, entry]));
    return data.disciplines[discipline].steps.map((step, index, steps) => {
      const before = steps[index - 1]?.standing;
      const after = step.standing;
      const change = (name, from, to) => (from === to ? [] : [from === "Non évalué" ? `${name} : ${to}` : `${name} : ${from} → ${to}`]);
      const changes = [
        ...EVENTS[discipline].flatMap((event) => change(EVENT_NAMES[event], eventLabel(before, event), eventLabel(after, event))),
        ...change(DISCIPLINES[discipline], globalLabel(before), globalLabel(after)),
      ];
      const added = step.covers.map((id) => byId.get(id)).filter(Boolean);
      const details = [step.cause === "performance" ? null : CAUSES[step.cause]];
      details.push(
        ...added.map(({ row: line, withdrawal }) => `${EVENT_NAMES[line.event]} ${View.formatMark(line)}, le ${View.formatDay(line.performed_on)}${withdrawal ? " (retirée depuis)" : ""}`),
      );
      const excluded = step.assessments.filter(({ reasons }) => reasons.includes("other-category")).length;
      if (step.cause === "category" && excluded) details.push(excluded > 1 ? `${excluded} performances ne comptent plus` : "1 performance ne compte plus");
      if (step.reference_state !== "official" && changes.length) details.push("rang indicatif");
      if (step.cause === "version") details.push(versionText(step.reference_version, step.reference_state));
      return {
        at: step.computed_at,
        heading: changes.length ? changes.join(" · ") : `${DISCIPLINES[discipline]} : rang inchangé`,
        text: details.filter(Boolean).join(" · "),
      };
    });
  }
  function history(data) {
    const steps = View.RANKED.flatMap((discipline) => historySteps(data, discipline)).sort((a, b) => b.at.localeCompare(a.at));
    const nodes = [back()];
    View.RANKED.forEach((discipline) => {
      const best = Engine.highest(data.facts, data.results, discipline);
      if (best?.rank) nodes.push(el("p", "ranking-text", `Meilleur rang définitif atteint en ${DISCIPLINES[discipline]} : ${View.rankName(best.rank)} · seuils ${View.versionLabel(best.version)}`));
    });
    if (steps.length) {
      const list = el("ol", "ranking-history");
      steps.forEach(({ at, heading, text }) => {
        const item = el("li");
        const time = el("time", "", View.formatInstant(at));
        time.dateTime = at;
        item.append(time, el("strong", "", heading), el("span", "", text));
        list.append(item);
      });
      nodes.push(list);
    } else nodes.push(el("p", "ranking-text", "Rien pour l'instant. Ton historique commence avec ton premier record validé en force ou en course."));
    const other = el("p", "ranking-text");
    const records = el("a", "ranking-link", "Ma progression à l'entraînement");
    records.href = "historique.html";
    other.append("Tes programmes passés et tes records sont ailleurs : ", records);
    nodes.push(other);
    return { title: "Historique de mes classements", lead: "Chaque changement de rang, avec sa raison.", nodes };
  }

  // ---- Messages en tête de page ----------------------------------------------
  let messages = [];
  function noticesFor(data) {
    const nodes = messages.map((text) => notice(text));
    const lost = data.performances.filter(({ row: line }) => line.refused || line.erased);
    const refused = lost.filter(({ row: line }) => line.refused);
    if (refused.length)
      nodes.push(
        notice(
          refused.length > 1
            ? `Ton compte a refusé ${refused.length} performances. Elles sont gardées sur cet appareil, mais ne comptent pas : ouvre-les pour les retirer, puis ajoute-les à nouveau.`
            : `Ton compte a refusé une performance (${EVENT_NAMES[refused[0].row.event]}). Elle est gardée sur cet appareil, mais ne compte pas : ouvre-la pour la retirer, puis ajoute-la à nouveau.`,
        ),
      );
    const erased = [...lost.map(({ row: line }) => line), ...data.rejectedChoices].filter((line) => line.erased);
    if (erased.length)
      nodes.push(
        notice(
          "Tes classements ont été effacés de ton compte depuis un autre appareil. Cet appareil en garde encore une copie, qui n'est plus envoyée.",
          action("Effacer aussi cette copie", "btn btn-outline", "discard-erased", () => erased.forEach((line) => window.LuxaRankingStore.discard(line.id))),
        ),
      );
    return nodes;
  }

  // ---- Affichage -------------------------------------------------------------
  const SLUGS = { running: "course", strength: "force", hyrox: "hyrox" };
  const VIEWS = { "": overview, classements: overview, course: detail("running"), force: detail("strength"), hyrox, historique: history, seuils: thresholds };
  const slugFromHash = () => window.location.hash.slice(1);
  let slug = Object.hasOwn(VIEWS, slugFromHash()) ? slugFromHash() : "";

  function screen(text, ...actions) {
    return { ...HOME, nodes: [row("ranking-card", el("p", "ranking-text", text), actions.length ? row("ranking-buttons", ...actions) : null)] };
  }
  // Rien n'est montré avant la première lecture du compte : sans elle, un membre
  // qui change d'appareil verrait l'écran de première visite.
  let settledFor = null;
  function screenFor(data, account) {
    if (data.outdated) return screen("Actualise la page pour voir ton classement validé.", action("Actualiser", "btn btn-primary", "reload", () => window.location.reload()));
    if (data.category) return VIEWS[slug](data);
    if (settledFor !== account.user.id) return screen("Chargement de tes classements…");
    if (account.error && !data.performances.length)
      return screen(
        "Tes classements n'ont pas pu être lus. Vérifie ta connexion, puis réessaie.",
        action("Réessayer", "btn btn-primary", "retry", () => window.LuxaAccount.syncNow()),
      );
    return slug === "seuils" || slug === "hyrox" ? VIEWS[slug](data) : firstVisit(data);
  }

  function render(view) {
    // Le focus reste sur la même commande après une mise à jour de l'écran.
    const focused = zone.contains(document.activeElement) || heroActions.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
    title.textContent = view.title;
    lead.textContent = view.lead;
    heroActions.replaceChildren(...(view.actions ?? []));
    heroActions.hidden = !view.actions;
    zone.replaceChildren(...view.nodes);
    if (focused) (document.querySelector(`[data-focus-key="${CSS.escape(focused)}"]`) ?? title).focus({ preventScroll: true });
  }

  // Annonce les résultats que le serveur vient de valider.
  let awaiting = null;
  let reached = {};
  function announce(data) {
    const done = data.performances.filter((entry) => awaiting?.has(entry.row.id) && entry.isCovered);
    done.forEach((entry) => {
      const { row: line, assessment, reasons } = entry;
      const rank = assessment?.rank ?? null;
      const name = rank ? View.rankName(rank) : "sous Bronze";
      const expected = Form.previews.get(line.id);
      if (reasons.length) status.textContent = `${EVENT_NAMES[line.event]} : ${View.reasonText(reasons[0], line.event)}`;
      else if (line.discipline === "hyrox") status.textContent = `${EVENT_NAMES[line.event]} : ${View.formatMark(line)}. Enregistré dans ton compte.`;
      else if (expected !== undefined && expected !== rank) {
        const text = `Résultat recalculé : ton rang validé est ${name}.`;
        messages.push(`${EVENT_NAMES[line.event]} : ${text}`);
        status.textContent = text;
      } else status.textContent = `${EVENT_NAMES[line.event]} : ${name}. Résultat validé.`;
    });
    awaiting = new Set(data.performances.filter((entry) => entry.isAlive && !entry.isCovered).map((entry) => entry.row.id));

    // Montée d'un rang définitif obtenue depuis cette page, ou par un nouveau record.
    const now = Object.fromEntries(View.RANKED.map((key) => [key, RANKS.indexOf(data.disciplines[key].official?.global?.definitive?.rank)]));
    const risen = View.RANKED.find((key) => now[key] > (reached[key] ?? Infinity) && done.some(({ row: line }) => line.discipline === key && (Form.previews.has(line.id) || Dashboard.isImported(line))));
    reached = now;
    return risen;
  }
  function celebrate(discipline) {
    const play = () => zone.querySelector(`[data-ranking-card="${discipline}"] .ranking-badge`)?.classList.add("is-leveling-up");
    const dialog = document.querySelector(".ranking-dialog[open]");
    if (dialog) dialog.addEventListener("close", play, { once: true });
    else play();
  }

  // Sans compte, seul le podium se lit. Il n'attend pas la session, sauf si l'appareil
  // connaît déjà un membre (indice is-member du <head>).
  function showVisitor(account) {
    const isWaiting = !account.ready && document.documentElement.classList.contains("is-member");
    visitorZone.hidden = !account.configured || isWaiting;
    if (!visitorZone.hidden && !visitorZone.childElementCount) visitorZone.append(Podium.section());
  }

  let shown = "";
  function update({ force = false } = {}) {
    const account = window.LuxaAccount.getState();
    if (!account.user) {
      if (shown) {
        Form.close();
        Form.previews.clear();
        Podium.reset();
        Proofs.reset();
        title.textContent = HOME.title;
        lead.textContent = HOME.lead;
        heroActions.replaceChildren();
        zone.replaceChildren();
        visitorZone.replaceChildren();
        notices.replaceChildren();
        status.textContent = "";
        Object.assign(scale, { category: null, age: null, weight: null });
        Object.assign(place, { context: "isolated", division: "open", latest: null });
        [shown, awaiting, reached, messages] = ["", null, {}, []];
      }
      settledFor = null;
      showVisitor(account);
      return;
    }
    if (!account.syncing && (account.lastSync || account.error)) settledFor = account.user.id;
    // Records et classements lus dans le compte : ceux d'un autre appareil sont là.
    const isRead = Boolean(account.lastSync) && !account.error;
    // L'état du compte change souvent : l'écran n'est refait que s'il en dépend.
    const signature = JSON.stringify([
      window.LuxaRankingStore.load(), slug, settledFor, account.validationFailed, navigator.onLine,
      settledFor && account.error, window.LuxaAthleteProfile.load().profile,
      isRead, window.luxaFitPerformance.getPerformance(),
    ]);
    if (signature === shown && !force) return;
    shown = signature;
    const data = View.read();
    // Enregistrer appelle de nouveau update() : l'affichage est déjà à jour.
    if (isRead && Dashboard.fill(data)) return;
    const risen = announce(data);
    notices.replaceChildren(...(data.outdated ? [] : noticesFor(data)));
    render(screenFor(data, account));
    if (risen) celebrate(risen);
    Form.refresh(data);
  }

  window.addEventListener("hashchange", () => {
    const next = slugFromHash();
    // Les autres ancres (haut de page, contenu) ne changent pas d'écran.
    if (!Object.hasOwn(VIEWS, next) || next === slug) return;
    slug = next;
    messages = [];
    update({ force: true });
    window.scrollTo({ top: 0, behavior: "instant" });
    title.focus({ preventScroll: true });
  });
  ["luxafit:accountchange", "luxafit:rankingchange", "storage", "online", "offline"].forEach((name) => window.addEventListener(name, () => update()));
  update();
})();
