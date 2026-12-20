// LUXA FIT — Test de require_current_client depuis la console du navigateur.
//
// À coller dans la console (F12) sur https://luxa.lucaslolo1312.workers.dev,
// connecté à son compte. Voir procedure-installation.md, étape 4.
//
// N'écrit rien. Les trois requêtes demandent session_minutes = 31 sur le profil
// du compte connecté. PostgreSQL vérifie d'abord les déclencheurs (dont la
// protection), puis la contrainte de la colonne, qui n'accepte que 30, 45, 60,
// 75 ou 90. Chaque requête est donc refusée et sa transaction annulée :
//   - code 23514 : la requête a passé la protection, refusée par la contrainte ;
//   - code P0001 : refusée par la protection.
// Prérequis : la contrainte existe (requête de contrôle de la procédure).
//
// N'affiche que le statut HTTP et le code d'erreur : jamais de jeton, jamais
// d'identifiant, jamais de donnée du profil.
//
// Résultats attendus :
//                   avant installation   après installation
//   sans en-tête    400 23514            400 P0001
//   en-tête 2       400 23514            400 23514
//   en-tête 0       400 23514            400 P0001

/* global window */
(async () => {
  const cfg = window.LUXA_SUPABASE_CONFIG;
  const cle = Object.keys(localStorage).find((k) =>
    /^sb-.+-auth-token$/.test(k),
  );
  const session = cle && JSON.parse(localStorage.getItem(cle));
  if (!cfg || !session || !session.access_token || !session.user) {
    console.log(
      "Pas de session : connecte-toi, recharge la page, puis recommence.",
    );
    return;
  }
  // Seul le profil du compte connecté : son identifiant vient de la session,
  // et le RLS limite de toute façon la requête à cette ligne.
  const url = `${cfg.url}/rest/v1/profiles?id=eq.${encodeURIComponent(session.user.id)}`;

  const essai = async (version) => {
    const headers = {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    };
    if (version !== null) headers["x-luxa-client"] = version;
    const reponse = await fetch(url, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ session_minutes: 31 }),
    });
    let code = "";
    try {
      code = (await reponse.json()).code || "";
    } catch {
      // Réponse sans corps (204) : aucun code.
    }
    return { statut: reponse.status, code };
  };

  const cas = [
    ["sans en-tête", null],
    ["en-tête 2", "2"],
    ["en-tête 0", "0"],
  ];
  const resultats = [];
  for (const [nom, version] of cas) {
    const r = await essai(version);
    resultats.push(r.code);
    console.log(nom.padEnd(14), r.statut, r.code || "(aucun code)");
    if (r.statut < 300) {
      console.log(
        "ARRÊT : une requête a été acceptée. Ne pas continuer, prévenir Claude.",
      );
      return;
    }
  }

  const vu = resultats.join(" ");
  if (vu === "23514 23514 23514") {
    console.log(
      "Protection absente : normal avant l'installation. Rien n'a été écrit.",
    );
  } else if (vu === "P0001 23514 P0001") {
    console.log(
      "Protection active et en-tête bien reçu par la base. Rien n'a été écrit.",
    );
  } else if (resultats[1] === "P0001") {
    console.log(
      "L'en-tête n'arrive pas à la base : lancer tout de suite protection-version-site-retour.sql.",
    );
  } else {
    console.log("Résultat inattendu : ne pas continuer, prévenir Claude.");
  }
})();
