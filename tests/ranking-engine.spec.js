import { createHash } from "node:crypto";
import { test, expect } from "./fixtures.js";
import { CASES_SHA, rankingCases } from "./unit/ranking-cases.mjs";

// Moteur des classements (lot K-3) : aucune page ne le charge encore. Ce test
// vérifie que chaque navigateur calcule exactement comme Node, donc comme le
// serveur qui recalculera les résultats officiels.
test("classements : mêmes résultats que Node dans ce navigateur", async ({
  page,
}) => {
  await page.goto("/404.html");
  await page.addScriptTag({ url: "/js/ranking-reference.js" });
  await page.addScriptTag({ url: "/js/ranking-engine.js" });
  const text = await page.evaluate(rankingCases);
  expect(JSON.parse(text)).toHaveLength(5060);
  expect(createHash("sha256").update(text).digest("hex")).toBe(CASES_SHA);
});
