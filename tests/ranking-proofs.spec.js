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
        submit_proof: ({ of_path: path, of_skills: skills }) => {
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
        unused_proofs: () =>
          (tables["storage.objects"] || [])
            .map(({ name }) => name)
            .filter(
              (name) =>
                !rows().some(
                  ({ path, status }) => path === name && status === "pending",
                ) && !window.__queue.some(({ path }) => path === name),
            ),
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
const files = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables["storage.objects"] || []);
const video = (size = 1000, name = "squat.mp4", mimeType = "video/mp4") => ({
  name,
  mimeType,
  buffer: Buffer.alloc(size),
});
const send = (page) =>
  dialog(page).getByRole("button", { name: "Envoyer", exact: true });
const openForm = (page) =>
  mine(page).getByRole("button", { name: "Envoyer une preuve" }).click();

test("un membre envoie une vidéo pour deux performances, puis annule un envoi", async ({
  page,
}) => {
  await openProofs(page);
  await expect(mine(page)).toContainText(
    "À prouver : Squat (150 kg), Bench (100 kg), 5 km (20:00).",
  );
  await expect(toValidate(page)).toBeHidden();
  await openForm(page);
  await send(page).click();
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "Choisis au moins une performance.",
  );
  await dialog(page).getByRole("checkbox", { name: "Squat : 150 kg" }).check();
  await dialog(page).getByRole("checkbox", { name: "Bench : 100 kg" }).check();
  await send(page).click();
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "Choisis une vidéo ou une photo.",
  );
  await dialog(page).locator('input[type="file"]').setInputFiles(video());
  await send(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(mine(page).getByRole("status")).toContainText("Preuve envoyée.");
  await expect(mine(page).locator(".ranking-proof")).toHaveText([
    /Squat : 150 kg\s*En attente/,
    /Bench : 100 kg\s*En attente/,
  ]);
  await expect(mine(page)).toContainText("À prouver : 5 km (20:00).");
  const [file, ...others] = await files(page);
  expect(others).toEqual([]);
  expect(file.name).toMatch(/^member-1\/[0-9a-f-]{36}\.mp4$/);

  await mine(page)
    .getByRole("button", { name: "Annuler l'envoi : Squat" })
    .click();
  await expect(mine(page).locator(".ranking-proof")).toHaveCount(1);
  // La même vidéo prouve encore le bench.
  expect(await files(page)).toHaveLength(1);
  await mine(page)
    .getByRole("button", { name: "Annuler l'envoi : Bench" })
    .click();
  await expect(mine(page).locator(".ranking-proof")).toHaveCount(0);
  await expect.poll(() => files(page)).toEqual([]);
});

test("photo réenregistrée en JPEG ; fichier trop lourd ou illisible refusé", async ({
  page,
}) => {
  await openProofs(page, { marks: { squat: 150 } });
  await openForm(page);
  // Une seule performance à prouver : déjà choisie.
  await expect(dialog(page).getByRole("checkbox")).toBeChecked();
  const picker = dialog(page).locator('input[type="file"]');
  const alert = dialog(page).getByRole("alert");
  // Un Buffer de plus de 50 Mo dépasse la limite de Playwright : fichier créé ici.
  await picker.evaluate((input) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array(50 * 1024 * 1024 + 1)], "long.mov", {
        type: "video/quicktime",
      }),
    );
    input.files = transfer.files;
  });
  await send(page).click();
  await expect(alert).toContainText("dépasse 50 Mo");
  await picker.setInputFiles(video(10, "a.avi", "video/x-msvideo"));
  await send(page).click();
  await expect(alert).toContainText("Choisis une vidéo MP4, MOV ou WebM");
  await picker.setInputFiles(video(10, "a.jpg", "image/jpeg"));
  await send(page).click();
  await expect(alert).toContainText("ne peut pas être lu");
  expect(await files(page)).toEqual([]);

  await picker.setInputFiles("assets/icon-192.png");
  await send(page).click();
  await expect(dialog(page)).toHaveCount(0);
  const [photo] = await files(page);
  expect(photo.type).toBe("image/jpeg");
  expect(photo.name).toMatch(/\.jpg$/);
});

test("envoi coupé : rien n'est perdu, le membre peut recommencer", async ({
  page,
}) => {
  await openProofs(page, { marks: { squat: 150 } });
  await openForm(page);
  await dialog(page).locator('input[type="file"]').setInputFiles(video());
  for (const [failure, text] of [
    ["réseau coupé", "Vérifie ta connexion"],
    [
      "new row violates row-level security policy",
      "Trop de preuves attendent déjà",
    ],
  ]) {
    await page.evaluate((message) => {
      window.__fakeSupabaseFail = { upload: message };
    }, failure);
    await send(page).click();
    await expect(dialog(page).getByRole("alert")).toContainText(text);
  }
  await page.evaluate(() => {
    window.__fakeSupabaseFail = null;
  });
  await send(page).click();
  await expect(mine(page).locator(".ranking-proof")).toHaveText([/En attente/]);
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
  await expect(mine(page).locator(".ranking-proof")).toHaveText([
    /Squat : 140 kg\s*Validée/,
    /Bench : 100 kgMotif : Barre coupée\s*Refusée/,
    /5 km : 19:50\s*Validée/,
  ]);
  // Le 5 km déclaré est moins bon que celui déjà validé.
  await expect(mine(page)).toContainText(
    "À prouver : Squat (150 kg), Bench (100 kg).",
  );
  await mine(page).getByRole("button", { name: "Retirer : Squat" }).click();
  await expect(mine(page).getByRole("status")).toHaveText(
    "Squat n'est plus dans le classement.",
  );
  await expect(mine(page).locator(".ranking-proof")).toHaveCount(2);
});

const QUEUE = [
  {
    path: "ana/1.mp4",
    pseudonym: "Ana",
    sex: "femme",
    division: null,
    skill: "squat",
    amount: 95,
    previous: 90,
    sent_at: "2026-12-22T10:00:00+00:00",
  },
  {
    path: "ana/1.mp4",
    pseudonym: "Ana",
    sex: "femme",
    division: null,
    skill: "bench",
    amount: 55,
    previous: null,
    sent_at: "2026-12-22T10:00:00+00:00",
  },
  {
    path: "tom/2.jpg",
    pseudonym: "Tom",
    sex: "homme",
    division: "open",
    skill: "skiErg",
    amount: 250,
    previous: null,
    sent_at: "2026-12-23T10:00:00+00:00",
  },
];

test("administrateur : voir la preuve, accepter, refuser avec un motif", async ({
  page,
}) => {
  await openProofs(page, { admin: true, queue: QUEUE });
  await expect(mine(page)).toBeHidden();
  const cards = toValidate(page).locator(".ranking-proof-file");
  await expect(cards).toHaveCount(2);
  const ana = cards.nth(0);
  await expect(ana).toContainText("Squat : 95 kgDéjà validé : 90 kg");
  await expect(
    ana.getByRole("link", { name: "Voir la vidéo (nouvel onglet)" }),
  ).toHaveAttribute("href", /preuves\/ana\/1\.mp4\?token=/);
  await expect(cards.nth(1)).toContainText("SkiErg : 4:10 (Open)");
  await expect(cards.nth(1).getByRole("link")).toHaveText(/Voir la photo/);

  await ana.getByRole("button", { name: "Accepter : Squat, Ana" }).click();
  await expect(toValidate(page).getByRole("status")).toHaveText(
    "Accepté : Ana, Squat.",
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
      of_path: "ana/1.mp4",
      of_skills: ["squat"],
      is_approved: true,
      of_reason: null,
    },
    {
      of_path: "ana/1.mp4",
      of_skills: ["bench"],
      is_approved: false,
      of_reason: "Barre coupée",
    },
    {
      of_path: "tom/2.jpg",
      of_skills: ["skiErg"],
      is_approved: true,
      of_reason: null,
    },
  ]);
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
  await expect(dialog(page)).toContainText("tes photos et vidéos de preuve");
  await dialog(page).getByRole("button", { name: "J'accepte" }).click();
  await openForm(page);
  await dialog(page).getByRole("checkbox", { name: "Squat : 150 kg" }).check();
  await dialog(page).locator('input[type="file"]').setInputFiles(video());
  await send(page).click();
  await expect(mine(page).locator(".ranking-proof")).toHaveCount(1);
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
    await expect(mine(page).locator(".ranking-proof")).toHaveCount(3);
    await axe(page, "mes preuves");
    await openForm(page);
    await axe(page, "fenêtre d'envoi");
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
  test("320 px : preuves du membre et fenêtre d'envoi", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await openProofs(page, { proofs: PROOFS });
    await openForm(page);
    expect(await overflow(page)).toEqual([0, 0]);
  });
});
