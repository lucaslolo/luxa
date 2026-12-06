// Fixture commune aux tests LUXA FIT.
//
// Garanties pour chaque test :
//   1. Aucune requête n'atteint Supabase ni le CDN du SDK : la configuration
//      est remplacée, ces domaines sont bloqués et toute tentative fait
//      échouer le test. La base de production n'est donc jamais touchée.
//   2. Les polices Google sont remplacées par une feuille vide (tests
//      rapides, sans dépendance réseau).
//   3. Toute erreur JavaScript (exception ou console.error) fait échouer le test.
//   4. L'écran d'intro est sauté (sauf `skipIntro: false`).
import { test as base, expect } from "@playwright/test";

const SUPABASE_HOSTS =
  /^https?:\/\/([^/]+\.)?(supabase\.(co|in|com)|luxa-test\.invalid)(\/|$)/;
const SDK_CDN = "https://cdn.jsdelivr.net/**";

/** Faux SDK Supabase en mémoire : aucune requête réseau. */
function installFakeSupabase() {
  const listeners = [];
  const error = (message) => ({ data: null, error: { message } });
  window.__fakeSupabaseCalls = [];
  window.supabase = {
    createClient(url, key) {
      window.__fakeSupabaseCalls.push(["createClient", url, key]);
      return {
        auth: {
          onAuthStateChange(callback) {
            listeners.push(callback);
            return { data: { subscription: { unsubscribe() {} } } };
          },
          async getSession() {
            return { data: { session: null }, error: null };
          },
          async signInWithPassword({ email }) {
            window.__fakeSupabaseCalls.push(["signInWithPassword", email]);
            return error("Invalid login credentials");
          },
          async signUp({ email }) {
            window.__fakeSupabaseCalls.push(["signUp", email]);
            return {
              data: { session: null, user: { id: "fake" } },
              error: null,
            };
          },
          async resetPasswordForEmail(email) {
            window.__fakeSupabaseCalls.push(["resetPasswordForEmail", email]);
            return { data: {}, error: null };
          },
          async signOut() {
            return { error: null };
          },
          async updateUser() {
            return { data: {}, error: null };
          },
        },
        from() {
          throw new Error("Le faux SDK n'autorise aucun accès aux tables.");
        },
      };
    },
  };
}

export const test = base.extend({
  /** "local" : site sans compte. "fake" : compte branché sur le faux SDK. */
  supabaseMode: ["local", { option: true }],
  /** false pour tester l'écran d'intro. */
  skipIntro: [true, { option: true }],
  /**
   * true pour charger les vraies polices Google (tests de mise en page) :
   * une police de secours est plus large que Barlow Condensed et fausserait
   * les mesures. Demande un accès à internet.
   */
  realFonts: [false, { option: true }],

  page: async ({ page, supabaseMode, skipIntro, realFonts }, use, testInfo) => {
    const blockedRequests = [];
    const errors = [];

    await page.route(SUPABASE_HOSTS, (route) => {
      blockedRequests.push(route.request().url());
      return route.abort("blockedbyclient");
    });
    await page.route(SDK_CDN, (route) => {
      blockedRequests.push(route.request().url());
      return route.abort("blockedbyclient");
    });
    if (!realFonts) {
      await page.route("https://fonts.googleapis.com/**", (route) =>
        route.fulfill({ status: 200, contentType: "text/css", body: "" }),
      );
      await page.route("https://fonts.gstatic.com/**", (route) =>
        route.fulfill({ status: 204, body: "" }),
      );
    }

    const config =
      supabaseMode === "fake"
        ? { url: "https://luxa-test.invalid", anonKey: "sb_publishable_test" }
        : { url: "", anonKey: "" };
    await page.route("**/js/supabase-config.js", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/javascript",
        body: `window.LUXA_SUPABASE_CONFIG = Object.freeze(${JSON.stringify(config)});`,
      }),
    );

    if (supabaseMode === "fake") await page.addInitScript(installFakeSupabase);
    if (skipIntro) {
      await page.addInitScript(() => {
        sessionStorage.setItem("luxa-intro-seen", "1");
      });
    }

    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error")
        errors.push(`console.error: ${message.text()}`);
    });

    await use(page);

    expect(blockedRequests, "aucune requête vers Supabase ou le CDN").toEqual(
      [],
    );
    const expected404 = testInfo.annotations.some(
      (a) => a.type === "expected-404",
    );
    const unexpected = errors.filter(
      (error) =>
        // Le 404 du document, quand le test l'attend.
        !(
          expected404 &&
          error.startsWith("console.error") &&
          /status of 404/.test(error)
        ) &&
        // Chromium interrompt la transition entre pages (@view-transition
        // dans style.css) quand un test renavigue en moins de 260 ms.
        // Propre à l'automatisation, sans effet pour un visiteur.
        !/^pageerror: Transition was aborted because of invalid state/.test(
          error,
        ),
    );
    expect(unexpected, "aucune erreur JavaScript").toEqual([]);
  },
});

export { expect };

/** Toutes les pages du site, avec un extrait de leur titre. */
export const PAGES = [
  { path: "/index.html", title: /Musculation, force, course et HYROX/ },
  { path: "/training.html", title: /Programmes d'entraînement/ },
  { path: "/physique.html", title: /Programme musculation personnalisé/ },
  { path: "/force.html", title: /Programme force SBD/ },
  { path: "/course.html", title: /Plan de course/ },
  { path: "/hyrox.html", title: /Préparation HYROX/ },
  { path: "/dashboard.html", title: /Dashboard performances/ },
  { path: "/compte.html", title: /Mon compte/ },
  { path: "/nutrition.html", title: /Nutrition/ },
  { path: "/mentalite.html", title: /Mentalité/ },
];

/** Profil valide, au format de luxa-fit-profile-v1. */
export const SAMPLE_PROFILE = {
  sex: "homme",
  age: 30,
  weight: 75,
  height: 180,
  goal: "muscle",
  experience: "intermediaire",
  days: 4,
  duration: 60,
  equipment: "salle",
  priority: "aucun",
  limitations: [],
};

/** Date locale au format AAAA-MM-JJ, dans `days` jours. */
export function inDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Écrit des données dans le localStorage avant le chargement de la page. */
export async function seedStorage(page, entries) {
  await page.addInitScript((data) => {
    for (const [key, value] of Object.entries(data)) {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, JSON.stringify(value));
      }
    }
  }, entries);
}
