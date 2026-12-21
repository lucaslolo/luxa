import { test, expect } from "./fixtures.js";

// Journal format 4 (lot P-J) : les réponses aux adaptations sont gardées toutes,
// fusionnées entre appareils par entrée entière, et un désaccord entre deux
// appareils est montré au membre, jamais tranché en silence.
// Conception : docs/superpowers/specs/2026-12-17-physique-v2/conception.md, § 11.6.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const ID = "sbd|p|load|bench|s-1";
const readLocal = (page) =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name)), LOG);
const remote = (page) =>
  page.evaluate(
    () => window.__fakeSupabaseTables.training_log?.[0]?.data ?? null,
  );
const synced = (page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const { user, syncing, unsynced } = window.LuxaAccount.getState();
        return Boolean(user) && !syncing && !unsynced.length;
      }),
    )
    .toBe(true);
// Le compte reçoit `data`, écrit par un autre appareil.
const writeRemote = (page, data) =>
  page.evaluate((value) => {
    const row = window.__fakeSupabaseTables.training_log[0];
    row.data = value;
    row.updated_at = window.__fakeSupabaseStamp();
  }, data);
const proposal = (extra = {}) => ({
  id: ID,
  program: "sbd",
  plan: "p",
  kind: "load",
  target: "bench",
  from: 80,
  to: 82.5,
  reason: "Toutes les séries réussies : +2,5 kg.",
  on: "2027-01-05",
  effective: "semaine 2",
  ...extra,
});

async function answerHere(page, answer, extra) {
  await page.evaluate(
    (entry) => window.LuxaTrainingLog.answerAdaptation(entry),
    { ...proposal(extra), answer },
  );
}

test("deux appareils répondent différemment : les deux réponses gardées, conflit montré", async ({
  page,
}) => {
  await page.goto("/dashboard.html");
  await synced(page);
  await answerHere(page, "accepted");
  await expect
    .poll(async () => (await remote(page))?.adaptations?.length)
    .toBe(1);
  await synced(page);
  // L'autre appareil a refusé la même proposition, hors ligne.
  const data = await remote(page);
  await writeRemote(page, {
    ...data,
    adaptations: [
      ...data.adaptations,
      { ...proposal(), answer: "declined", at: "2027-01-05T20:00:00.000Z" },
    ],
  });
  // Cet appareil répond à une autre proposition : les deux côtés ont changé.
  await answerHere(page, "accepted", {
    id: "sbd|p|sets|bench|s-2",
    kind: "sets",
    from: 4,
    to: 3,
  });
  await expect
    .poll(async () => (await remote(page))?.adaptations?.length)
    .toBe(3);
  await synced(page);
  const local = await readLocal(page);
  expect(local.adaptations).toHaveLength(3);
  expect(local.format).toBe(4);
  const status = await page.evaluate(
    (id) => window.LuxaTrainingLog.adaptationStatus(id),
    ID,
  );
  expect(status.conflict).toBe(true);
  // En attendant le choix du membre : la charge la plus basse.
  expect(status.value).toBe(80);
  expect(status.entries.map(({ answer }) => answer).sort()).toEqual([
    "accepted",
    "declined",
  ]);
});

test("même réponse présente des deux côtés : gardée une seule fois", async ({
  page,
}) => {
  await page.goto("/dashboard.html");
  await synced(page);
  await answerHere(page, "accepted");
  await expect
    .poll(async () => (await remote(page))?.adaptations?.length)
    .toBe(1);
  await synced(page);
  const data = await remote(page);
  const [mine] = data.adaptations;
  // L'autre appareil renvoie la même entrée (champs dans un autre ordre),
  // et une réponse à une autre proposition.
  const shuffled = Object.fromEntries(Object.entries(mine).reverse());
  await writeRemote(page, {
    ...data,
    adaptations: [
      shuffled,
      {
        ...proposal({ id: "sbd|p|exercise|bench|s-3", kind: "exercise" }),
        from: "bench",
        to: "db-bench",
        answer: "declined",
        at: "2027-01-06T08:00:00.000Z",
      },
    ],
  });
  await answerHere(page, "declined", {
    id: "sbd|p|volume|chest|bloc",
    kind: "volume",
    target: "chest",
    from: 12,
    to: 14,
  });
  await expect
    .poll(async () => (await remote(page))?.adaptations?.length)
    .toBe(3);
  await synced(page);
  const ids = (await readLocal(page)).adaptations.map(({ id }) => id).sort();
  expect(ids).toEqual([
    "sbd|p|exercise|bench|s-3",
    "sbd|p|load|bench|s-1",
    "sbd|p|volume|chest|bloc",
  ]);
  expect((await remote(page)).adaptations).toHaveLength(3);
});

test("journal de format 3 du compte relu en format 4, sans rien perdre", async ({
  page,
}) => {
  await page.goto("/dashboard.html");
  await synced(page);
  await page.evaluate(() =>
    window.LuxaTrainingLog.activate("sbd", { level: "expert" }),
  );
  await expect
    .poll(async () => Boolean((await remote(page))?.programs?.sbd))
    .toBe(true);
  await synced(page);
  // Le compte contient encore un journal de format 3 (version précédente).
  const data = await remote(page);
  const format3 = { ...data, format: 3 };
  delete format3.adaptations;
  await writeRemote(page, format3);
  await page.evaluate(() => window.LuxaAccount.syncNow());
  await synced(page);
  expect((await readLocal(page)).programs.sbd.settings).toEqual(
    data.programs.sbd.settings,
  );
  // La prochaine écriture passe le journal en format 4, des deux côtés.
  await answerHere(page, "accepted");
  await expect.poll(async () => (await remote(page))?.format).toBe(4);
  await synced(page);
  expect((await remote(page)).programs.sbd.since).toBe(data.programs.sbd.since);
});
