import { expect, SAMPLE_PROFILE, seedStorage, test } from "./fixtures.js";
import { axe, dialog, open, overflow } from "./ranking-page-tools.js";

// Preuves du classement : envoi par le membre, décision de l'administrateur. Les droits
// et les règles de la base sont testés à part (docs/superpowers/specs/
// 2026-12-23-preuves-classement/test-base.mjs). Ici, de fausses fonctions SQL gardent
// les envois dans une table de la page.
test.use({ supabaseMode: "member" });

async function openProofs(
  page,
  { admin = false, isIn = true, proofs = [], queue = [], marks } = {},
) {
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": { squat: 150, bench: 100, fiveKm: "20:00" },
  });
  await page.addInitScript(
    (given) => {
      const tables = window.__fakeSupabaseTables;
      if (given.isIn && !tables.podium_members)
        tables.podium_members = [{ user_id: "member-1", page_id: null }];
      tables.ranking_proofs ||= given.proofs.map((proof) => ({
        user_id: "member-1",
        division: null,
        reason: null,
        ...proof,
      }));
      window.__queue = given.queue;
      window.__decisions = [];
      window.__fakePodium = () => [];
      const rows = () => tables.ranking_proofs;
      window.__fakeProofs = {
        my_proofs: () => ({
          is_admin: given.admin,
          marks: tables.podium_members?.length ? given.marks : null,
          division: "open",
          proofs: structuredClone(rows()),
        }),
        submit_proof: ({ of_path: path, of_skills: skills, ...rest }) => {
          window.__sent = rest;
          tables.ranking_proofs = [
            ...rows().filter(
              ({ skill, status }) =>
                !skills.includes(skill) || status === "approved",
            ),
            ...skills.map((skill) => ({
              user_id: "member-1",
              skill,
              path,
              status: "pending",
              reference: rest.of_details.mail
                ? path.split("/")[1].slice(0, 8).toUpperCase()
                : null,
              amount: given.marks[skill],
              division: null,
              reason: null,
            })),
          ];
          return null;
        },
        proof_queue: () => (given.admin ? window.__queue : []),
        decide_proof: (args) => {
          window.__decisions.push(args);
          const before = window.__queue.length;
          window.__queue = window.__queue.filter(
            ({ path, skill }) =>
              path !== args.of_path || !args.of_skills.includes(skill),
          );
          return before - window.__queue.length;
        },
      };
    },
    {
      admin,
      isIn,
      proofs,
      queue,
      marks: marks ?? { squat: 150, bench: 100, fiveKm: 1200 },
    },
  );
  await open(page);
}
const mine = (page) => page.locator(".ranking-proofs.is-member");
const toValidate = (page) => page.locator(".ranking-proofs.is-admin");
// Les envois ; les autres lignes disent ce qu'il reste à prouver.
const done = (page) =>
  mine(page).locator(".ranking-proof", { has: page.locator(".ranking-tag") });
const files = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables["storage.objects"] || []);
const send = (page) =>
  dialog(page).getByRole("button", { name: "Envoyer", exact: true });
const openForm = (page, sport = "SBD") =>
  mine(page)
    .getByRole("button", { name: `Envoyer une preuve : ${sport}` })
    .click();

const MAIL = "fitluxa@gmail.com";
const step = (page) =>
  page.getByRole("dialog", { name: "Envoie ta preuve par e-mail" });

test("SBD : demande enregistrée, puis e-mail déjà rempli", async ({ page }) => {
  await openProofs(page);
  await expect(mine(page)).toContainText(
    "SBDÀ prouver : Squat (150 kg), Bench (100 kg).Il faut une vidéo par mouvement",
  );
  await expect(toValidate(page)).toBeHidden();
  await openForm(page);
  await expect(dialog(page).locator('input[type="file"]')).toHaveCount(0);
  await send(page).click();
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "Choisis au moins une performance.",
  );
  await dialog(page).getByRole("checkbox", { name: "Bench : 100 kg" }).check();
  await send(page).click();
  await expect(step(page)).toBeVisible();
  const { reference } = await page.evaluate(
    () => window.__fakeSupabaseTables.ranking_proofs[0],
  );
  expect(reference).toMatch(/^[0-9A-F]{8}$/);
  expect(await page.evaluate(() => window.__sent)).toEqual({
    of_details: { mail: true },
  });
  const subject = `Preuve ${reference} : Bench 100 kg`;
  await expect(step(page)).toContainText(MAIL);
  await expect(step(page)).toContainText(subject);
  const href = await step(page)
    .getByRole("link", { name: "Écrire l'e-mail" })
    .getAttribute("href");
  expect(href.startsWith(`mailto:${MAIL}?`)).toBe(true);
  expect(new URL(href).searchParams.get("subject")).toBe(subject);
  expect(await files(page)).toEqual([]);

  // Fenêtre fermée trop tôt : l'e-mail se retrouve dans « Mes preuves ».
  await page.keyboard.press("Escape");
  await expect(done(page)).toHaveText([/Bench : 100 kg\s*En attente/]);
  await expect(mine(page)).toContainText("À prouver : Squat (150 kg).");
  await mine(page)
    .getByRole("button", { name: "Voir l'e-mail à envoyer : Bench" })
    .click();
  await expect(step(page)).toContainText(subject);
  await page.keyboard.press("Escape");
  await mine(page)
    .getByRole("button", { name: "Annuler l'envoi : Bench" })
    .click();
  await expect(done(page)).toHaveCount(0);
});

test("adresse et objet copiés, ou à recopier", async ({ page }) => {
  await openProofs(page, { marks: { musculation: 3 } });
  await expect(mine(page)).toContainText("À prouver : Rang Musculation (Or).");
  await openForm(page, "Musculation");
  await expect(dialog(page)).toContainText("jamais tes photos ni tes notes");
  await send(page).click();
  await page.evaluate(() => {
    window.__copied = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          if (window.__copied.length) throw new Error("refusé");
          window.__copied.push(text);
        },
      },
    });
  });
  const copy = step(page).getByRole("button", { name: /Copier/ });
  await copy.click();
  await expect(step(page).getByRole("status")).toHaveText(
    "Adresse et objet copiés.",
  );
  expect(await page.evaluate(() => window.__copied[0])).toMatch(
    /^fitluxa@gmail\.com\nPreuve [0-9A-F]{8} : Rang Musculation Or$/,
  );
  await copy.click();
  await expect(step(page).getByRole("status")).toContainText("recopie");
});

test("Course à pied : lien Strava, ou photo par e-mail", async ({ page }) => {
  await openProofs(page, { marks: { fiveKm: 1200, tenKm: 2600 } });
  await openForm(page, "Course à pied");
  const link = dialog(page).getByLabel("Lien de ta sortie Strava");
  const alert = dialog(page).getByRole("alert");
  await dialog(page).getByRole("checkbox", { name: "5 km : 20:00" }).check();
  for (const wrong of [
    "https://strava.com.pirate.fr/activities/1",
    "https://www.strava.com/athletes/1",
    "javascript:alert(1)",
  ]) {
    await link.fill(wrong);
    await send(page).click();
    await expect(alert).toContainText("Colle le lien d'une sortie Strava");
  }
  await link.fill("https://www.strava.com/activities/123456/?utm_source=app");
  await send(page).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(mine(page).getByRole("status")).toContainText("Preuve envoyée.");
  expect(await page.evaluate(() => window.__sent)).toEqual({
    of_details: { link: "https://www.strava.com/activities/123456" },
  });
  await openForm(page, "Course à pied");
  await send(page).click();
  await expect(step(page)).toContainText("10 km");
});

test("HYROX : temps officiel, sans fichier", async ({ page }) => {
  await openProofs(page, { marks: { hyrox: 4500, skiErg: 240 } });
  await openForm(page, "HYROX");
  await expect(dialog(page).locator('input[type="file"]')).toHaveCount(0);
  await expect(dialog(page)).toContainText("Catégorie : HYROX Open Homme");
  // Tous les temps de la course sont déjà choisis.
  for (const box of await dialog(page).getByRole("checkbox").all())
    await expect(box).toBeChecked();
  await dialog(page).getByLabel("Prénom").fill("Alex");
  const alert = dialog(page).getByRole("alert");
  await send(page).click();
  await expect(alert).toContainText("Remplis le prénom, le nom");
  await dialog(page).getByLabel("Nom", { exact: true }).fill("Martin");
  await dialog(page).getByLabel("Lieu de la course").fill("Paris");
  await dialog(page).getByLabel("Date de la course").fill("2099-01-01");
  await send(page).click();
  await expect(alert).toHaveText("Vérifie la date de ta course.");
  await dialog(page).getByLabel("Date de la course").fill("2026-04-23");
  await send(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.__sent.of_details)).toEqual({
    first_name: "Alex",
    last_name: "Martin",
    place: "Paris",
    date: "2026-04-23",
  });
});

test("envoi coupé : rien n'est perdu, le membre peut recommencer", async ({
  page,
}) => {
  await openProofs(page, { marks: { squat: 150 } });
  await openForm(page);
  await page.evaluate(() => {
    window.__fakeSupabaseFail = { submit_proof: "réseau coupé" };
  });
  await send(page).click();
  await expect(dialog(page).getByRole("alert")).toContainText(
    "Vérifie ta connexion",
  );
  await page.evaluate(() => {
    window.__fakeSupabaseFail = null;
  });
  await send(page).click();
  await expect(step(page)).toBeVisible();
  await expect(done(page)).toHaveText([/En attente/]);
});

const PROOFS = [
  { skill: "squat", status: "approved", amount: 140, path: "a" },
  {
    skill: "bench",
    status: "refused",
    amount: 100,
    reason: "Barre coupée",
    path: "b",
  },
  { skill: "fiveKm", status: "approved", amount: 1190, path: "c" },
];

test("refus expliqué, record battu à prouver, performance validée retirée", async ({
  page,
}) => {
  await openProofs(page, {
    proofs: PROOFS,
  });
  await expect(done(page)).toHaveText([
    /Squat : 140 kg\s*Validée/,
    /Bench : 100 kgMotif : Barre coupée\s*Refusée/,
    /5 km : 19:50\s*Validée/,
  ]);
  // Le 5 km déclaré est moins bon que celui déjà validé.
  await expect(mine(page)).toContainText(
    "À prouver : Squat (150 kg), Bench (100 kg).",
  );
  await expect(mine(page)).not.toContainText("À prouver : 5 km");
  await mine(page).getByRole("button", { name: "Retirer : Squat" }).click();
  await expect(mine(page).getByRole("status")).toHaveText(
    "Squat n'est plus dans le classement.",
  );
  await expect(done(page)).toHaveCount(2);
});

const QUEUE = [
  {
    path: "ana/abcdef01-0000-4000-8000-000000000000",
    pseudonym: "Ana",
    sex: "femme",
    division: null,
    skill: "squat",
    amount: 95,
    previous: 90,
    sent_at: "2026-12-22T10:00:00+00:00",
    details: { mail: true },
  },
  {
    path: "ana/abcdef01-0000-4000-8000-000000000000",
    pseudonym: "Ana",
    sex: "femme",
    division: null,
    skill: "bench",
    amount: 55,
    previous: null,
    sent_at: "2026-12-22T10:00:00+00:00",
    details: { mail: true },
  },
  {
    path: "tom/abcdef02-0000-4000-8000-000000000000",
    pseudonym: "Tom",
    sex: "homme",
    division: "open",
    skill: "skiErg",
    amount: 250,
    previous: null,
    sent_at: "2026-12-23T10:00:00+00:00",
    details: { mail: true },
  },
];

test("administrateur : retrouver l'e-mail, accepter, refuser avec un motif", async ({
  page,
}) => {
  await openProofs(page, { admin: true, queue: QUEUE });
  await expect(mine(page)).toBeHidden();
  const cards = toValidate(page).locator(".ranking-proof-file");
  await expect(cards).toHaveCount(2);
  const ana = cards.nth(0);
  await expect(ana).toContainText("Squat : 95 kgDéjà validé : 90 kg");
  await expect(ana).toContainText("cherche le numéro ABCDEF01");
  await expect(
    ana.getByRole("link", { name: "Chercher l'e-mail (nouvel onglet)" }),
  ).toHaveAttribute(
    "href",
    `https://mail.google.com/mail/?authuser=${MAIL}#search/ABCDEF01`,
  );
  await expect(cards.nth(1)).toContainText("SkiErg : 4:10 (Open)");

  await ana.getByRole("button", { name: "Accepter : Squat, Ana" }).click();
  await expect(toValidate(page).getByRole("status")).toHaveText(
    "Accepté : Ana, Squat. Pense à supprimer son e-mail.",
  );
  await expect(ana.locator(".ranking-proof")).toHaveCount(1);
  await expect(
    toValidate(page).getByRole("heading", { name: "Performances à valider" }),
  ).toBeFocused();

  await ana.getByRole("button", { name: "Refuser : Bench, Ana" }).click();
  await dialog(page).getByRole("textbox").fill("Barre coupée");
  await dialog(page)
    .getByRole("button", { name: "Refuser", exact: true })
    .click();
  await expect(cards).toHaveCount(1);
  await cards.getByRole("button", { name: "Accepter : SkiErg, Tom" }).click();
  await expect(toValidate(page)).toContainText(
    "Rien à valider pour l'instant.",
  );
  expect(await page.evaluate(() => window.__decisions)).toEqual([
    {
      of_path: "ana/abcdef01-0000-4000-8000-000000000000",
      of_skills: ["squat"],
      is_approved: true,
      of_reason: null,
    },
    {
      of_path: "ana/abcdef01-0000-4000-8000-000000000000",
      of_skills: ["bench"],
      is_approved: false,
      of_reason: "Barre coupée",
    },
    {
      of_path: "tom/abcdef02-0000-4000-8000-000000000000",
      of_skills: ["skiErg"],
      is_approved: true,
      of_reason: null,
    },
  ]);
});

test("administrateur : lien Strava et course officielle", async ({ page }) => {
  const row = (path, skill, amount, values) => ({
    ...QUEUE[2],
    path,
    skill,
    amount,
    division: null,
    ...values,
  });
  const link = "https://www.strava.com/activities/123456";
  await openProofs(page, {
    admin: true,
    queue: [
      row("tom/mail", "musculation", 7, {}),
      row("tom/lien", "fiveKm", 1200, { details: { link } }),
      row("tom/faux", "tenKm", 2700, { details: { link: "javascript:1" } }),
      row("tom/course", "hyrox", 4500, {
        division: "open",
        details: {
          first_name: "Tom",
          last_name: "Martin",
          place: "Paris",
          date: "2026-04-23",
        },
      }),
    ],
  });
  const cards = toValidate(page).locator(".ranking-proof-file");
  await expect(cards.nth(0)).toContainText("Rang Musculation : Ultime");
  await expect(cards.nth(1).getByRole("link")).toHaveAttribute("href", link);
  await expect(cards.nth(2).getByRole("link")).toHaveCount(0);
  await expect(cards.nth(2)).toContainText("Ce lien n'est pas valable");
  await expect(cards.nth(3)).toContainText("Martin Tom");
  await expect(cards.nth(3)).toContainText("23 avr. 2026");
  await expect(cards.nth(3)).toContainText("HYROX Open Homme");
  await expect(cards.nth(3).getByRole("link")).toHaveAttribute(
    "href",
    "https://results.hyrox.com/",
  );
});

test("administrateur : tout accepter ; décision non enregistrée signalée", async ({
  page,
}) => {
  await openProofs(page, { admin: true, queue: QUEUE });
  const cards = toValidate(page).locator(".ranking-proof-file");
  await page.evaluate(() => {
    window.__fakeSupabaseFail = { decide_proof: "réseau coupé" };
  });
  const all = cards.nth(0).getByRole("button", { name: "Tout accepter : Ana" });
  await all.click();
  await expect(toValidate(page).getByRole("status")).toContainText(
    "n'a pas été enregistrée",
  );
  await expect(cards).toHaveCount(2);
  await page.evaluate(() => {
    window.__fakeSupabaseFail = null;
  });
  await all.click();
  await expect(cards).toHaveCount(1);
  expect(
    await page.evaluate(() => window.__decisions.map((row) => row.of_skills)),
  ).toEqual([["squat", "bench"]]);
});

test("hors du classement, rien à prouver ; quitter le classement efface l'attente", async ({
  page,
}) => {
  await openProofs(page, { isIn: false });
  await expect(page.locator(".ranking-podium")).toContainText(
    "Tu n'y apparais pas",
  );
  await expect(mine(page)).toBeHidden();
  await page
    .getByRole("button", { name: "Apparaître dans le classement" })
    .click();
  await expect(dialog(page)).toContainText("tes photos, tes vidéos");
  await dialog(page).getByRole("button", { name: "J'accepte" }).click();
  await openForm(page);
  await dialog(page).getByRole("checkbox", { name: "Squat : 150 kg" }).check();
  await send(page).click();
  await expect(done(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Ne plus apparaître" }).click();
  await expect(mine(page)).toBeHidden();
  await expect.poll(() => files(page)).toEqual([]);
});

test("supprimer son compte efface aussi ses fichiers", async ({ page }) => {
  await openProofs(page);
  await page.evaluate(async () => {
    window.__fakeSupabaseDeleteAccount = true;
    window.__fakeSupabaseTables["storage.objects"] = [
      { name: "member-1/a.mp4" },
      { name: "autre/b.mp4" },
    ];
    await window.LuxaAccount.deleteAccount();
  });
  expect(await files(page)).toEqual([{ name: "autre/b.mp4" }]);
});

test.describe("Accessibilité (axe-core)", () => {
  // Les pages refusent les scripts ajoutés : axe demande de lever cette règle.
  test.use({ bypassCSP: true });
  test("performances à valider", async ({ page }) => {
    await openProofs(page, { admin: true, queue: QUEUE });
    await expect(toValidate(page).locator(".ranking-proof-file")).toHaveCount(
      2,
    );
    await axe(page, "administrateur");
  });
  test("mes preuves et la fenêtre d'envoi", async ({ page }) => {
    await openProofs(page, { proofs: PROOFS });
    await expect(done(page)).toHaveCount(3);
    await axe(page, "mes preuves");
    await openForm(page);
    await axe(page, "fenêtre d'envoi");
    await dialog(page)
      .getByRole("checkbox", { name: "Squat : 150 kg" })
      .check();
    await send(page).click();
    await expect(step(page)).toBeVisible();
    await axe(page, "e-mail à envoyer");
  });
  test("fenêtre d'une course officielle", async ({ page }) => {
    await openProofs(page, { marks: { hyrox: 4500 } });
    await openForm(page, "HYROX");
    await axe(page, "course officielle");
  });
});

test.describe("mise en page", () => {
  test.use({ realFonts: true });
  const LONG = "Anastasia".repeat(6);
  for (const width of [320, 1280])
    test(`${width} px : rien ne déborde`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openProofs(page, {
        admin: true,
        queue: [{ ...QUEUE[0], pseudonym: LONG }, ...QUEUE.slice(2)],
      });
      await expect(toValidate(page).getByText(LONG).first()).toBeVisible();
      expect(await overflow(page)).toEqual([0]);
    });
  for (const sport of ["Musculation", "SBD", "Course à pied", "HYROX"])
    test(`320 px : preuves du membre et envoi ${sport}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await openProofs(page, {
        proofs: PROOFS.slice(0, 2),
        marks: { musculation: 3, squat: 150, fiveKm: 1200, hyrox: 4500 },
      });
      await openForm(page, sport);
      expect(await overflow(page)).toEqual([0, 0]);
      if (sport === "HYROX") return;
      await send(page).click();
      await expect(step(page)).toBeVisible();
      expect(await overflow(page)).toEqual([0, 0]);
    });
});
