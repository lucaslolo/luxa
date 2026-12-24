import { test, expect } from "./fixtures.js";

// Mes données (dashboard.html) et Progression (historique.html) : une rubrique à la fois, choisie par l'ancre de l'adresse
// (js/main.js). Les liens profonds des autres pages ouvrent la bonne rubrique.
const SECTIONS = ["profil", "saisie", "physiologie"];

const tabs = (page) =>
  page.getByRole("navigation", { name: "Rubriques de mes données" });

async function expectOnly(page, id) {
  for (const section of SECTIONS) {
    const locator = page.locator(`#${section}`);
    if (section === id) await expect(locator).toBeVisible();
    else await expect(locator).toBeHidden();
  }
}

test.describe("Mes données : rubriques", () => {
  test.use({ supabaseMode: "member", realFonts: true });

  test("s'ouvre sur le profil, puis un onglet affiche sa rubrique", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await expectOnly(page, "profil");
    const profile = tabs(page).getByRole("link", { name: "Profil" });
    await expect(profile).toHaveAttribute("aria-current", "true");

    await tabs(page).getByRole("link", { name: "Physiologie" }).click();
    await expect(page).toHaveURL(/#physiologie$/);
    await expectOnly(page, "physiologie");
    await expect(profile).not.toHaveAttribute("aria-current");

    await page.goBack();
    await expectOnly(page, "profil");
  });

  test("une saisie non enregistrée reste là quand on change de rubrique", async ({
    page,
  }) => {
    // Remplir le champ lance un défilement fluide : Playwright touchait l'onglet
    // pendant ce mouvement, 22 px à côté. Sans animation, la page ne bouge plus.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/dashboard.html#saisie");
    const squat = page
      .locator("[data-performance-form]")
      .getByLabel("Squat", { exact: false });
    await squat.fill("142.5");
    await tabs(page).getByRole("link", { name: "Profil" }).click();
    await expectOnly(page, "profil");
    await tabs(page).getByRole("link", { name: "Performances" }).click();
    await expect(squat).toHaveValue("142.5");
  });

  test("performances : niveaux en tête, puis Musculation, SBD, course et HYROX", async ({
    page,
  }) => {
    await page.goto("/dashboard.html#saisie");
    const ids = [
      "member-ranks-title",
      "musculation",
      "sbd",
      "course-a-pied",
      "kilometres",
      "hyrox-performance",
    ];
    const tops = [];
    for (const id of ids) {
      const box = await page.locator(`#${id}`).boundingBox();
      tops.push(box.y);
    }
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    expect(
      await page
        .locator("[data-member-rank]")
        .evaluateAll((rows) => rows.map((row) => row.dataset.memberRank)),
    ).toEqual(["physique", "strength", "running", "hyrox"]);
  });

  for (const [hash, section] of [
    ["alimentation", "profil"],
    ["sbd", "saisie"],
    ["course-a-pied", "saisie"],
    ["test-12-minutes", "saisie"],
    ["hyrox-performance", "saisie"],
    ["musculation", "saisie"],
    ["kilometres", "saisie"],
  ]) {
    test(`le lien #${hash} ouvre sa rubrique, sans cacher la cible sous les onglets`, async ({
      page,
    }) => {
      await page.goto(`/dashboard.html#${hash}`);
      await expectOnly(page, section);
      const target = page.locator(`#${hash}`);
      await expect(target).toBeInViewport();
      await expect
        .poll(async () => {
          const bar = await tabs(page).boundingBox();
          const box = await target.boundingBox();
          return box.y - (bar.y + bar.height);
        })
        .toBeGreaterThanOrEqual(-1);
    });
  }

  // À l'ouverture du compte, les rubriques sont toutes visibles un instant, puis
  // main.js en masque trois : la page change de hauteur après le défilement, et
  // Safari ne corrige pas la position. Ici, un bloc ajouté puis retiré au-dessus
  // de la cible reproduit ce changement à coup sûr.
  const offset = async (page, hash) => {
    const bar = await tabs(page).boundingBox();
    const box = await page.locator(hash).boundingBox();
    return Math.round(box.y - (bar.y + bar.height));
  };

  test("la cible reste en place quand la page change de hauteur", async ({
    page,
  }) => {
    const hash = "#hyrox-performance";
    await page.goto("/dashboard.html" + hash);
    await expect.poll(() => offset(page, hash)).toBeLessThan(80);
    await page.evaluate(() => {
      const block = document.createElement("div");
      block.id = "bloc-test";
      block.style.height = "900px";
      document.querySelector("#saisie").prepend(block);
    });
    await expect.poll(() => offset(page, hash)).toBeLessThan(80);
    await page.evaluate(() => document.querySelector("#bloc-test").remove());
    await expect.poll(() => offset(page, hash)).toBeGreaterThanOrEqual(-1);
    expect(await offset(page, hash)).toBeLessThan(80);
  });

  test("un geste du membre libère la page : elle n'est plus ramenée à l'ancre", async ({
    page,
  }) => {
    await page.goto("/dashboard.html#hyrox-performance");
    await expect(page.locator("#hyrox-performance")).toBeInViewport();
    await page.keyboard.press("Shift");
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      document.body.append(
        Object.assign(document.createElement("div"), {
          style: "height: 300px",
        }),
      );
    });
    // Le réalignement, s'il avait lieu, viendrait dans les deux images suivantes.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
        ),
    );
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("les temps HYROX sont repliés, et ouverts par leur lien", async ({
    page,
  }) => {
    await page.goto("/dashboard.html#saisie");
    const table = page.getByRole("table", { name: "Temps HYROX modifiables" });
    await expect(table).toBeHidden();
    await page.getByText("Temps de course et de stations").click();
    await expect(table).toBeVisible();

    await page.goto("/index.html");
    await page.goto("/dashboard.html#hyrox-performance");
    await expect(table).toBeVisible();
  });

  test("le lien d'évitement ne change pas de rubrique", async ({ page }) => {
    await page.goto("/dashboard.html#saisie");
    await page.getByRole("link", { name: "Aller au contenu" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
    await expectOnly(page, "saisie");
  });

  test("l'impression sort toutes les rubriques", async ({ page }) => {
    await page.goto("/dashboard.html");
    await page.emulateMedia({ media: "print" });
    for (const id of SECTIONS) {
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
  });
});

test.describe("Progression : rubriques", () => {
  test.use({ supabaseMode: "member" });

  test("s'ouvre sur les courbes, puis un onglet affiche sa rubrique", async ({
    page,
  }) => {
    await page.goto("/historique.html");
    const nav = page.getByRole("navigation", {
      name: "Rubriques de ma progression",
    });
    const sections = {
      Courbes: "courbes",
      Semaine: "semaine",
      Records: "records",
      Objectifs: "ameliorer",
      Badges: "badges",
      Programmes: "programmes-passes",
    };
    for (const [name, id] of Object.entries(sections)) {
      if (id !== "courbes")
        await nav.getByRole("link", { name, exact: true }).click();
      await expect(nav.locator("[aria-current]")).toHaveText(name);
      for (const other of Object.values(sections))
        await expect(page.locator(`#${other}`)).toBeVisible({
          visible: other === id,
        });
    }
  });

  for (const id of ["badges", "ameliorer"]) {
    test(`l'ancien lien dashboard.html#${id} mène à Progression`, async ({
      page,
    }) => {
      await page.goto(`/dashboard.html#${id}`);
      await expect(page).toHaveURL(new RegExp(`/historique\\.html#${id}$`));
      await expect(page.locator(`#${id}`)).toBeVisible();
    });
  }
});
