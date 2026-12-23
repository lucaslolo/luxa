// Page « Mon compte » : connexion, inscription, mot de passe et données en ligne.
(() => {
  const account = window.LuxaAccount;
  if (!account) throw new Error("La page Compte nécessite js/account.js.");

  const views = document.querySelectorAll("[data-account-view]");
  const forms = {};
  document.querySelectorAll("[data-auth-form]").forEach((form) => {
    forms[form.dataset.authForm] = form;
  });
  const authStatus = document.querySelector("[data-auth-status]");

  function setStatus(element, message, state) {
    if (!element) return;
    element.textContent = message;
    element.dataset.state = state;
  }

  // Messages Supabase traduits en français.
  function explain(error) {
    const message = (error && error.message) || "";
    if (/invalid login credentials/i.test(message)) return "E-mail ou mot de passe incorrect.";
    if (/already registered|already been registered/i.test(message)) return "Un compte existe déjà avec cet e-mail. Connecte-toi.";
    if (/email not confirmed/i.test(message)) return "Confirme d'abord ton adresse e-mail avec le lien reçu.";
    if (/rate limit|too many/i.test(message)) return "Trop de tentatives. Patiente quelques minutes avant de réessayer.";
    if (/password/i.test(message) && /(short|weak|at least)/i.test(message)) return "Mot de passe trop faible : 8 caractères minimum.";
    if (/fetch|network|charger/i.test(message)) return "Connexion au serveur impossible. Vérifie ta connexion internet.";
    // Refus du déclencheur check_invitation_code.
    if (/luxa-invitation-refused/i.test(message)) return "Compte non créé : le code d'invitation n'est pas le bon. Vérifie-le auprès de la personne qui te l'a donné.";
    if (/database error/i.test(message)) return "Le serveur n'a pas pu créer ton profil : vérifie que la migration SQL a bien été exécutée dans Supabase.";
    if (/invalid.*(url|api key)|supabaseUrl|apikey/i.test(message)) return "Configuration Supabase invalide : vérifie l'URL et la clé dans js/supabase-config.js.";
    if (/redirect/i.test(message)) return "Adresse de redirection refusée : ajoute l'adresse de compte.html dans Supabase (Authentication → URL Configuration).";
    console.error("[LUXA FIT] Erreur Supabase :", error);
    return `Une erreur est survenue : ${message || "erreur inconnue"}.`;
  }

  async function withButton(form, task) {
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      await task();
    } finally {
      if (button) button.disabled = false;
    }
  }

  // ---- Vues ------------------------------------------------------------------
  function showView(name) {
    views.forEach((view) => {
      view.hidden = view.dataset.accountView !== name;
    });
  }

  function formatDate(value) {
    return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
  }

  // Juste après une connexion sur cette page (ou le lien de confirmation de
  // l'inscription), un membre sans profil rejoint le questionnaire. Jamais lors
  // d'une simple visite, ni si la synchronisation a échoué.
  const QUESTIONNAIRE = "dashboard.html?questionnaire";
  let arriving = account.getState().justConfirmed;
  function openQuestionnaire(state) {
    if (state.ready && !state.user) arriving = true;
    if (!arriving || !state.user || state.syncing || !state.completeness) return;
    arriving = false;
    if (state.error || state.recovery || state.completeness.profile) return;
    try {
      // Bienvenue du nouveau membre, jouée à l'arrivée (js/welcome.js).
      sessionStorage.setItem("luxa-welcome", "1");
    } catch (error) {
      console.warn("Bienvenue indisponible.", error);
    }
    window.location.assign(QUESTIONNAIRE);
  }

  function render(state) {
    if (!state.configured) return showView("unconfigured");
    if (!state.ready) return showView("loading");
    if (state.recovery) return showView("recovery");
    if (!state.user) return showView("signed-out");

    showView("signed-in");
    const name = state.displayName || state.user.email.split("@")[0];
    document.querySelector("[data-account-greeting]").textContent = `Bonjour ${name}`;
    document.querySelector("[data-account-email]").textContent = state.user.email;
    const nameInput = forms["display-name"].elements.namedItem("displayName");
    if (document.activeElement !== nameInput) nameInput.value = state.displayName;

    const title = document.querySelector("[data-sync-title]");
    const text = document.querySelector("[data-sync-text]");
    if (state.syncing) {
      title.textContent = "Synchronisation en cours…";
      text.textContent = "Tes données sont en cours d'envoi et de récupération.";
    } else if (state.error) {
      title.textContent = "Synchronisation interrompue";
      text.textContent = state.unsynced.length ? `${state.error} À envoyer : ${state.unsynced.join(", ")}.` : state.error;
    } else if (state.unsynced.length) {
      title.textContent = "Synchronisation incomplète";
      text.textContent = `Pas encore enregistré dans ton compte : ${state.unsynced.join(", ")}. Ces données restent sur cet appareil.`;
    } else {
      title.textContent = "Données synchronisées";
      text.textContent = state.lastSync
        ? `Dernière synchronisation : ${formatDate(state.lastSync)}. Chaque modification de Mes données est envoyée automatiquement.`
        : "Chaque modification de Mes données est envoyée automatiquement.";
    }
    renderChecklist(state.completeness);
  }

  // Indique ce qui est déjà enregistré sur le compte et ce qui reste à remplir.
  function renderChecklist(completeness) {
    const list = document.querySelector("[data-account-checklist]");
    if (!list) return;
    list.replaceChildren();
    if (!completeness) return;
    [
      ["profile", "Profil (date de naissance, poids, objectif…)", QUESTIONNAIRE],
      ["performance", "Performances (SBD, course, HYROX)", "dashboard.html#saisie"],
      ["hyrox", "Temps de course HYROX détaillés (facultatif)", "dashboard.html#hyrox-performance"],
    ].forEach(([key, label, href]) => {
      const item = document.createElement("li");
      const done = completeness[key];
      item.className = done ? "is-done" : "is-missing";
      const text = document.createElement("span");
      text.textContent = label;
      item.append(text);
      if (done) {
        const tag = document.createElement("small");
        tag.textContent = "Enregistré";
        item.append(tag);
      } else {
        const link = document.createElement("a");
        link.href = href;
        link.textContent = "Renseigner ↗";
        item.append(link);
      }
      list.append(item);
    });
  }

  // Historique affiché : membre et synchronisation dont il vient. Lu après
  // chaque synchronisation, même incomplète ; retiré dès que le membre change.
  let historyLoadedFor = null;
  let historyOwner = null;
  async function loadHistory(state) {
    const container = document.querySelector("[data-history]");
    const owner = state.user?.id ?? null;
    if (owner !== historyOwner) {
      historyOwner = owner;
      historyLoadedFor = null;
      const waiting = document.createElement("p");
      waiting.className = "account-sync-text";
      waiting.textContent = "Chargement…";
      container.replaceChildren(waiting);
    }
    const version = `${owner}|${state.lastSync?.getTime() ?? ""}`;
    // completeness : null tant que la première synchronisation n'est pas finie.
    if (!owner || state.syncing || !state.completeness || historyLoadedFor === version) return;
    historyLoadedFor = version;
    try {
      const rows = await account.fetchHistory(10);
      // Déconnexion ou synchronisation plus récente pendant la lecture.
      if (historyLoadedFor !== version) return;
      container.replaceChildren();
      if (!rows.length) {
        const empty = document.createElement("p");
        empty.className = "account-sync-text";
        empty.textContent = "Aucune performance enregistrée pour l'instant. Mets à jour tes records dans Mes données.";
        container.append(empty);
        return;
      }
      const table = document.createElement("table");
      table.className = "sbd-program-table account-history-table";
      const headings = ["Date", "Développé couché", "Squat", "Soulevé de terre", "5 km", "10 km", "Semi-marathon", "Marathon", "HYROX"];
      const head = document.createElement("thead");
      const headRow = document.createElement("tr");
      headings.forEach((label) => {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = label;
        headRow.append(th);
      });
      head.append(headRow);
      const body = document.createElement("tbody");
      // Performance pas encore renseignée à cette date : « — ».
      const shown = (value, format) => (value ? format(value) : "—");
      const kg = (value) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} kg`;
      rows.forEach((row) => {
        const tr = document.createElement("tr");
        [
          formatDate(row.recorded_at),
          shown(row.bench_kg, kg),
          shown(row.squat_kg, kg),
          shown(row.deadlift_kg, kg),
          shown(row.five_km_seconds, account.formatRunTime),
          shown(row.ten_km_seconds, account.formatRunTime),
          shown(row.half_marathon_seconds, account.formatHyroxTime),
          shown(row.marathon_seconds, account.formatHyroxTime),
          shown(row.hyrox_seconds, account.formatHyroxTime),
        ].forEach((value, index) => {
          const td = document.createElement("td");
          td.textContent = value;
          td.dataset.label = headings[index];
          if (value === "—") td.dataset.empty = "";
          tr.append(td);
        });
        body.append(tr);
      });
      table.append(head, body);
      container.append(table);
    } catch (error) {
      if (historyLoadedFor !== version) return;
      console.error(error);
      container.textContent = "Impossible de charger l'historique pour le moment.";
    }
  }

  window.addEventListener("luxafit:accountchange", (event) => {
    render(event.detail);
    loadHistory(event.detail);
    openQuestionnaire(event.detail);
  });
  // Le compte peut être prêt avant ce script : l'historique aussi est lu ici.
  render(account.getState());
  loadHistory(account.getState());
  openQuestionnaire(account.getState());

  // ---- Onglets connexion / inscription ---------------------------------------
  const tabs = Array.from(document.querySelectorAll("[data-auth-tab]"));
  // focusField : false quand on navigue entre onglets au clavier, pour que le
  // focus reste sur l'onglet (modèle d'onglets WAI-ARIA).
  function showForm(name, { focusField = true } = {}) {
    ["signin", "signup", "reset"].forEach((key) => {
      forms[key].hidden = key !== name;
    });
    tabs.forEach((tab) => {
      const selected = tab.dataset.authTab === name || (name === "reset" && tab.dataset.authTab === "signin");
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    setStatus(authStatus, "", "info");
    const firstField = forms[name].querySelector("input");
    if (focusField && firstField) firstField.focus({ preventScroll: true });
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => showForm(tab.dataset.authTab));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      const next = tabs[(index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
      showForm(next.dataset.authTab, { focusField: false });
      next.focus();
    });
  });
  document.querySelectorAll("[data-auth-show]").forEach((button) =>
    button.addEventListener("click", () => showForm(button.dataset.authShow)),
  );
  // Lien « Créer mon compte » de l'espace membre : ouvre l'inscription.
  if (window.location.hash === "#inscription") showForm("signup", { focusField: false });

  // Afficher / masquer le mot de passe.
  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = button.parentElement.querySelector("input");
      const visible = input.type === "text";
      input.type = visible ? "password" : "text";
      button.textContent = visible ? "Afficher" : "Masquer";
      button.setAttribute("aria-label", visible ? "Afficher le mot de passe" : "Masquer le mot de passe");
    });
  });

  // ---- Formulaires -----------------------------------------------------------
  const value = (form, name) => String(form.elements.namedItem(name).value || "").trim();

  forms.signin.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    withButton(form, async () => {
      setStatus(authStatus, "Connexion…", "info");
      try {
        await account.signIn({ email: value(form, "email"), password: form.elements.namedItem("password").value });
        setStatus(authStatus, "", "success");
      } catch (error) {
        setStatus(authStatus, explain(error), "error");
      }
    });
  });

  forms.signup.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    withButton(form, async () => {
      setStatus(authStatus, "Création du compte…", "info");
      try {
        const { needsConfirmation } = await account.signUp({
          email: value(form, "email"),
          password: form.elements.namedItem("password").value,
          displayName: value(form, "displayName"),
          invitationCode: value(form, "invitationCode"),
        });
        setStatus(
          authStatus,
          needsConfirmation
            ? "Compte créé ! Ouvre l'e-mail de confirmation que tu viens de recevoir pour l'activer."
            : "Compte créé, bienvenue !",
          "success",
        );
        if (needsConfirmation) form.reset();
      } catch (error) {
        setStatus(authStatus, explain(error), "error");
      }
    });
  });

  forms.reset.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    withButton(form, async () => {
      try {
        await account.resetPassword(value(form, "email"));
        setStatus(authStatus, "Si un compte existe avec cet e-mail, un lien de réinitialisation vient d'être envoyé.", "success");
      } catch (error) {
        setStatus(authStatus, explain(error), "error");
      }
    });
  });

  forms["update-password"].addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const status = document.querySelector("[data-recovery-status]");
    withButton(form, async () => {
      try {
        await account.updatePassword(form.elements.namedItem("password").value);
        form.reset();
      } catch (error) {
        setStatus(status, explain(error), "error");
      }
    });
  });

  forms["display-name"].addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const status = document.querySelector("[data-name-status]");
    withButton(form, async () => {
      try {
        await account.updateDisplayName(value(form, "displayName"));
        setStatus(status, "Pseudo mis à jour.", "success");
      } catch (error) {
        setStatus(status, explain(error), "error");
      }
    });
  });

  document.querySelector("[data-sync-now]").addEventListener("click", () => account.syncNow());
  // Effacement interrompu : dire ce qui est fait et ce qui reste, puis la cause.
  function explainErasure(error, erased) {
    const cause = explain(error);
    if (erased) return `Tes données ont été effacées, en ligne et sur cet appareil, mais la déconnexion a échoué. ${cause}`;
    if (!error.kept) return cause;
    const kept = error.partial
      ? `Effacement incomplet. Pas encore effacé : ${error.kept.join(", ")}. Le reste est effacé, en ligne et sur cet appareil.`
      : "L'effacement n'a pas abouti.";
    return `${kept} ${cause} Recommence pour tout effacer.`;
  }

  document.querySelector("[data-delete-data]").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const status = document.querySelector("[data-delete-status]");
    const confirmed = window.confirm(
      "Effacer ton profil, tes performances, ton historique, tes temps HYROX, tes objectifs, tes séances validées, tes classements, ta place sur le podium, tes preuves, ta page et ta nutrition (allergies et pesées), en ligne et sur cet appareil ? Cette action est définitive.",
    );
    if (!confirmed) return;
    button.disabled = true;
    let erased = false;
    try {
      await account.deleteRemoteData();
      erased = true;
      // Déconnexion : elle vide aussi l'appareil, sinon ses données seraient renvoyées.
      await account.signOut();
      setStatus(authStatus, "Tes données ont été effacées, en ligne et sur cet appareil, et tu as été déconnecté.", "success");
    } catch (error) {
      setStatus(status, explainErasure(error, erased), "error");
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector("[data-delete-account]").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const status = document.querySelector("[data-delete-account-status]");
    const confirmed = window.confirm(
      "Supprimer définitivement ton compte et toutes tes données ? Il sera impossible de les récupérer.",
    );
    if (!confirmed) return;
    button.disabled = true;
    setStatus(status, "Suppression en cours…", "info");
    try {
      await account.deleteAccount();
      setStatus(status, "", "success");
      setStatus(authStatus, "Ton compte et toutes tes données ont été supprimés.", "success");
    } catch (error) {
      setStatus(
        status,
        error.unavailable
          ? "La suppression automatique n'est pas encore disponible et rien n'a été effacé. Contacte LUXA FIT sur Instagram pour supprimer ton compte."
          : explain(error),
        "error",
      );
    } finally {
      button.disabled = false;
    }
  });
})();
