// @ts-check
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT) || 4173;
// Même fuseau pour les navigateurs et pour Node, qui calcule les dates des
// tests (inDays…). Sans cela, un serveur en UTC (GitHub Actions) décale
// l'heure, et le jour lui-même entre 23 h et minuit UTC.
const TIMEZONE = "Europe/Paris";
process.env.TZ = TIMEZONE;
const BASE_URL = `http://localhost:${PORT}`;

/**
 * Tests de bout en bout de LUXA FIT.
 * Le site est servi par scripts/serve.mjs ; Supabase est toujours isolé
 * (voir tests/fixtures.js).
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",

  use: {
    baseURL: BASE_URL,
    locale: "fr-FR",
    timezoneId: TIMEZONE,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    // Responsive : un Android et un petit iPhone.
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] } },
    { name: "mobile-safari", use: { ...devices["iPhone SE"] } },
  ],

  webServer: {
    command: "node scripts/serve.mjs",
    url: `${BASE_URL}/index.html`,
    env: { PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
