// Configuration ESLint (flat config) de LUXA FIT.
//
// Deux mondes :
//   - js/**        scripts navigateur classiques (<script src>), pas de modules ES ;
//   - le reste     outillage Node en ESM (configs, scripts/, tests/).
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";

// Globales partagées entre les scripts du site (voir CLAUDE.md).
const luxaGlobals = {
  LUXA_SUPABASE_CONFIG: "readonly",
  LuxaAccount: "readonly",
  LuxaAthleteProfile: "readonly",
  LuxaExercises: "readonly",
  LuxaExerciseDemos: "readonly",
  LuxaPhysiqueEngine: "readonly",
  LuxaGarminRuns: "readonly",
  LuxaGoals: "readonly",
  LuxaHeartRate: "readonly",
  LuxaMeals: "readonly",
  LuxaMindset: "readonly",
  LuxaNutrition: "readonly",
  LuxaNutritionScience: "readonly",
  LuxaRunAnalysis: "readonly",
  LuxaRunFile: "readonly",
  LuxaSessionRecords: "readonly",
  LuxaProgramCoach: "readonly",
  LuxaProgramLoad: "readonly",
  LuxaProgramLock: "readonly",
  LuxaProgramRhythm: "readonly",
  LuxaProgramWeekPicker: "readonly",
  LuxaPerformanceDrawings: "readonly",
  LuxaRankBadges: "readonly",
  LuxaRankLevelUp: "readonly",
  LuxaRankShow: "readonly",
  LuxaRankSound: "readonly",
  LuxaRankingEngine: "readonly",
  LuxaRankingForm: "readonly",
  LuxaRankingPodium: "readonly",
  LuxaRankingProofs: "readonly",
  LuxaPageMedia: "readonly",
  LuxaRankingReference: "readonly",
  LuxaRankingStore: "readonly",
  LuxaRankingView: "readonly",
  LuxaScroll: "readonly",
  LuxaSessionMode: "readonly",
  LuxaProgramFocus: "readonly",
  LuxaSessionVisuals: "readonly",
  LuxaSessionTracker: "readonly",
  LuxaTrainingCharts: "readonly",
  LuxaHyroxStations: "readonly",
  LuxaWeeklyKm: "readonly",
  LuxaWelcome: "readonly",
  LuxaProgramResult: "readonly",
  LuxaTrainingLog: "readonly",
  LuxaTrainingScience: "readonly",
  luxaFitPerformance: "readonly",
  luxaHyroxRaceData: "readonly",
  LuxaHyroxEvents: "readonly",
  LuxaHyroxCapture: "readonly",
  LuxaHyroxRaces: "readonly",
  supabase: "readonly",
};

export default defineConfig([
  globalIgnores([
    "node_modules/",
    "test-results/",
    "playwright-report/",
    "blob-report/",
    "supabase/.temp/",
    ".wrangler/",
  ]),

  js.configs.recommended,

  {
    name: "luxa/browser-scripts",
    files: ["js/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: { ...globals.browser, ...luxaGlobals },
    },
    rules: {
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-implicit-globals": "error",
      "no-unused-vars": ["error", { args: "after-used", caughtErrors: "none" }],
      "prefer-const": "error",
      "no-var": "error",
    },
  },

  {
    name: "luxa/node-tooling",
    files: ["**/*.{js,mjs}"],
    ignores: ["js/**"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node },
    },
  },

  {
    name: "luxa/playwright-tests",
    files: ["tests/**/*.js"],
    languageOptions: {
      // Le code passé à page.evaluate / addInitScript s'exécute dans le navigateur.
      globals: { ...globals.browser },
    },
  },
]);
