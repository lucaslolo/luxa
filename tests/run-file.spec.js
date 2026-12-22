import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";
import { fitFile, zipFile } from "./run-file-builder.js";

// Fichier de la montre (.zip de Garmin Connect ou .fit) déposé dans
// « Valider ma séance » : analyse, comparaison avec la séance prévue et
// données facultatives remplies. Toutes les courses sont inventées.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const readLog = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), LOG);

// Programme Course commencé il y a 3 jours.
async function openRunning(page) {
  const since = inDays(-3);
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "46:00",
      hyrox: "1:15:00",
    },
    "luxa-fit-goals-v1": {
      running: {
        distance: 10,
        time: 2700,
        weeklyKm: 30,
        longestKm: 10,
        frequency: 3,
        start: since,
        date: inDays(81),
      },
    },
    [LOG]: {
      sessions: [],
      starts: { running: since },
      programs: { running: { since, settings: { rank: "or" } } },
    },
  });
  await page.goto("/course.html");
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
  const tracker = page
    .locator(".sbd-week-card:not([hidden]) .session-tracker")
    .first();
  await tracker.locator("summary").first().click();
  await expect(tracker.locator("form")).toBeVisible();
  return tracker;
}
const drop = (tracker, name, buffer) =>
  tracker
    .getByLabel("Fichier de ta montre")
    .setInputFiles({ name, mimeType: "application/octet-stream", buffer });
const status = (tracker) =>
  tracker.locator(".session-tracker-file .dashboard-status");
const save = (tracker) =>
  tracker.getByRole("button", { name: "Enregistrer la séance" }).click();
const yesterday = () => new Date(Date.now() - 864e5);

test("le .zip de Garmin Connect remplit la séance, sans répondre à la place du membre", async ({
  page,
}) => {
  const tracker = await openRunning(page);
  const start = yesterday();
  await drop(
    tracker,
    "course.zip",
    zipFile("1_ACTIVITY.fit", fitFile({ start })),
  );
  await expect(status(tracker)).toContainText("Course lue");
  const report = tracker.locator(".session-tracker-report");
  await expect(report).toContainText(
    "3 km · 17:30 · 5:50/km · 150 bpm en moyenne, 165 au maximum",
  );
  await expect(report).toContainText("Allure moyenne : 5:50/km pour ");
  await expect(report).toContainText(
    "Z1 6 %, Z2 57 %, Z3 29 %, Z4 6 %, Z5 3 %",
  );
  await report.getByText("Voir tour par tour").click();
  await expect(report.getByRole("row")).toHaveCount(4);
  await expect(report.getByRole("row").nth(3)).toHaveText("315:40160");
  await expect(
    tracker.getByRole("radio", { name: "Objectif atteint" }),
  ).not.toBeChecked();

  await tracker.getByRole("radio", { name: "Objectif atteint" }).check();
  await save(tracker);
  await expect(tracker.locator(".session-tracker-state")).toContainText(
    "3 km, 18 min, 5:50/km, 150 bpm",
  );
  const [session] = (await readLog(page)).sessions;
  // Zones à la seconde près, alors que les champs sont en minutes.
  expect(session.measures).toEqual({
    seconds: 1050,
    distance: 3,
    hrAvg: 150,
    hrMax: 165,
    zones: [60, 600, 300, 60, 30],
    source: "mesure",
  });
  expect(session.items[0].actual.speed).toBeCloseTo(3600 / 350, 1);
  expect(new Date(session.date).getDate()).toBe(start.getDate());
});

test("ni le fichier ni le parcours ne sont gardés ou envoyés", async ({
  page,
}) => {
  const tracker = await openRunning(page);
  const sent = [];
  page.on("request", (request) => sent.push(request.postData() ?? ""));
  await drop(tracker, "course.fit", fitFile({ start: yesterday() }));
  await expect(status(tracker)).toContainText("Course lue");
  await tracker.getByRole("radio", { name: "Objectif atteint" }).check();
  await save(tracker);
  await expect(tracker.locator(".session-tracker-state")).toContainText("3 km");
  const { sessions } = await readLog(page);
  expect(Object.keys(sessions[0].measures).sort()).toEqual([
    "distance",
    "hrAvg",
    "hrMax",
    "seconds",
    "source",
    "zones",
  ]);
  expect(sent.join("")).not.toMatch(/laps|points|\.FIT/);
});

test("séance facile courue trop fort : c'est dit", async ({ page }) => {
  const tracker = await openRunning(page);
  await drop(
    tracker,
    "course.fit",
    fitFile({ start: yesterday(), zones: [0, 10, 40, 100, 500, 400, 0] }),
  );
  await expect(tracker.locator(".session-tracker-report")).toContainText(
    "intense pour une séance facile",
  );
});

test("mauvais fichier : message clair, rien n'est rempli", async ({ page }) => {
  const tracker = await openRunning(page);
  await drop(tracker, "notes.fit", Buffer.from("ceci n'est pas une course"));
  await expect(status(tracker)).toContainText("n'est pas reconnu");
  await drop(tracker, "photos.zip", zipFile("photo.jpg", Buffer.from("x")));
  await expect(status(tracker)).toContainText(
    "ne contient pas de fichier .fit",
  );
  const broken = zipFile("1.fit", fitFile());
  await drop(tracker, "coupe.zip", broken.subarray(0, 200));
  await expect(status(tracker)).toContainText("incomplet ou abîmé");
  await tracker.getByText("Date, durée, distance").click();
  await expect(tracker.getByLabel("Distance totale")).toHaveValue("");
});

test("masqué pour une séance non faite", async ({ page }) => {
  const tracker = await openRunning(page);
  await expect(tracker.getByLabel("Fichier de ta montre")).toBeVisible();
  await tracker.getByRole("radio", { name: "Non fait" }).check();
  await expect(tracker.getByLabel("Fichier de ta montre")).toBeHidden();
});

test("à 320 px, l'analyse tient dans le formulaire", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const tracker = await openRunning(page);
  await drop(
    tracker,
    "course-du-dimanche-matin.zip",
    zipFile("1.fit", fitFile({ start: yesterday() })),
  );
  await expect(status(tracker)).toContainText("Course lue");
  await tracker.getByText("Voir tour par tour").click();
  const wide = await tracker.locator("form").evaluate((form) => {
    const { right } = form.getBoundingClientRect();
    return [...form.querySelectorAll("*")]
      .filter((node) => node.getBoundingClientRect().right > right + 1)
      .map((node) => node.className || node.tagName);
  });
  expect(wide).toEqual([]);
});
