// Audit d'accessibilité automatique (axe-core, règles WCAG 2.0 à 2.2, niveaux A et AA)
// sur toutes les pages, en visiteur et en membre.
//
// Les défauts déjà connus sont listés dans CONNUS, règle par règle et élément par élément :
// ils restent tolérés tant qu'ils ne sont pas corrigés, mais tout nouveau défaut fait
// échouer le test. Quand un défaut connu est corrigé, retirer sa ligne d'ici.
// axe ne remplace pas une vérification manuelle (clavier, lecteur d'écran) : il ne détecte
// qu'une partie des problèmes.
import AxeBuilder from "@axe-core/playwright";
import { test, expect, PAGES } from "./fixtures.js";

const REGLES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// Défauts connus au 20/12/2026 (relevés sur chromium et mobile-safari).
// `html` : texte qui doit figurer dans le code HTML de l'élément signalé ;
// `cible` : texte qui doit figurer dans son sélecteur ; `page` : page concernée.
const CONNUS = [
  // Pastilles des carrousels mobiles : cible tactile sous 24 px.
  { regle: "target-size", html: "mobile-carousel-dot" },
  // Unités grisées des listes de durée et textes d'aide de HYROX / Hybride : contraste trop faible.
  { regle: "color-contrast", html: "duration-picker-unit" },
  { regle: "color-contrast", html: "field-hint" },
  { regle: "color-contrast", html: 'id="hyrox-goal-hint"' },
  { regle: "color-contrast", html: "data-hyrox-sbd-status" },
  // Unité grisée des champs de performance (ex. pénalité burpees HYROX) : contraste trop faible.
  { regle: "color-contrast", cible: ".performance-input-wrap" },
  // Liens Instagram / TikTok / YouTube de l'accueil : nom accessible sans le texte visible.
  { regle: "label-content-name-mismatch", html: "social-" },
  // Liste défilante de « Mes programmes » en mobile : non atteignable au clavier.
  { regle: "scrollable-region-focusable", page: "/programmes.html" },
];

const estConnu = (regle, page, noeud) =>
  CONNUS.some(
    (c) =>
      c.regle === regle &&
      (!c.page || c.page === page) &&
      (!c.html || noeud.html.includes(c.html)) &&
      (!c.cible || noeud.target.join(" ").includes(c.cible)),
  );

test.describe("Accessibilité (axe-core)", () => {
  // Desktop et plus petit mobile : les règles d'axe ne dépendent pas du moteur,
  // inutile de répéter l'audit sur les cinq projets.
  test.skip(
    ({ browserName, isMobile }) =>
      !(browserName === "chromium" && !isMobile) &&
      !(browserName === "webkit" && isMobile),
    "audit lancé sur chromium (desktop) et mobile-safari seulement",
  );

  for (const [mode, nom] of [
    ["fake", "visiteur"],
    ["member", "membre"],
  ]) {
    test.describe(nom, () => {
      test.use({ supabaseMode: mode });

      for (const { path } of PAGES) {
        test(`${path} : aucun nouveau défaut d'accessibilité`, async ({
          page,
        }) => {
          // Pas d'animation d'apparition : le contraste est mesuré sur l'état final.
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.goto(path);
          await page.waitForLoadState("networkidle");

          const { violations } = await new AxeBuilder({ page })
            .withTags(REGLES)
            .analyze();
          const nouveaux = violations.flatMap((v) =>
            v.nodes
              .filter((noeud) => !estConnu(v.id, path, noeud))
              .map(
                (noeud) =>
                  `${v.id} (${v.impact}) : ${noeud.target.join(" ")} — ${v.help}`,
              ),
          );
          expect(nouveaux, "nouveaux défauts d'accessibilité").toEqual([]);
        });
      }
    });
  }
});
