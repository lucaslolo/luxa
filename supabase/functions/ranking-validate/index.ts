// Validation officielle des classements (Edge Function Supabase, Deno).
//
// Le moteur est le fichier du site, importé tel quel : jamais de copie ni de
// seconde écriture. Tout le comportement est dans handler.js.
// L'extension .ts est celle que Supabase attend : le code reste du JavaScript,
// pour que Node puisse aussi l'exécuter (tests/unit/ranking-validate.unit.mjs).
// Conception et limites : docs/superpowers/specs/2026-12-21-classements/k5a/.
import "../../../js/ranking-reference.js";
import "../../../js/ranking-engine.js";
import { createHandler, keyFrom } from "./handler.js";

const { LuxaRankingEngine, LuxaRankingReference } = globalThis;
const env = (name) => Deno.env.get(name);

Deno.serve(
  createHandler({
    engine: LuxaRankingEngine,
    states: LuxaRankingReference.STATES,
    url: env("SUPABASE_URL"),
    // Fournies par Supabase à chaque fonction. La clé privilégiée ne sert qu'à
    // enregistrer les résultats et ne quitte jamais cet environnement.
    publicKey: keyFrom(
      env("SUPABASE_PUBLISHABLE_KEYS"),
      env("SUPABASE_ANON_KEY"),
    ),
    secretKey: keyFrom(
      env("SUPABASE_SECRET_KEYS"),
      env("SUPABASE_SERVICE_ROLE_KEY"),
    ),
  }),
);
