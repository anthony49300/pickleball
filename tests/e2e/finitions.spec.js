"use strict";
// Finitions : badges sur peu de matchs, textes coupés sur téléphone,
// bouton « Vider l'historique » sans historique.
const { test, expect } = require("@playwright/test");
const { watchPage, expectNoProblems, goTo, addPlayers, step, generate, scoreRound } = require("./helpers");

let problems;
test.beforeEach(async ({ page }) => { problems = watchPage(page); });

const badgeTitles = (page) => page.locator("#badgesContainer .badge-card .eyebrow").allTextContents();

test("badges Canonnière, Roc Défensif et Maître du Différentiel : 3 matchs minimum", async ({ page }) => {
  await page.goto("index.html");
  await addPlayers(page, ["Alice", "Bruno", "Chloé", "David"]);
  await step(page, "courts", -1); // 1 terrain : chacun joue chaque tour
  await generate(page);
  await scoreRound(page, 0);
  await scoreRound(page, 1);
  await goTo(page, "classement");
  let titles = await badgeTitles(page);
  for (const t of ["Canonnière", "Roc Défensif", "Maître du Différentiel"]) expect(titles).not.toContain(t);

  await goTo(page, "jouer");
  await scoreRound(page, 2);
  await goTo(page, "classement");
  titles = await badgeTitles(page);
  for (const t of ["Canonnière", "Roc Défensif", "Maître du Différentiel"]) expect(titles).toContain(t);
  expectNoProblems(problems);
});

for (const pageName of ["index.html", "tournoi.html"]) {
  test(`${pageName} : « Vider l'historique » masqué tant que l'historique est vide`, async ({ page }) => {
    await page.goto(pageName);
    await goTo(page, "historique");
    const btn = page.locator(pageName === "index.html" ? "#clearHistoryBtn" : "#clearTournamentHistoryBtn");
    await expect(btn).toBeHidden();
    if (pageName === "index.html") {
      await goTo(page, "preparer");
      await addPlayers(page, ["Alice", "Bruno", "Chloé", "David"]);
      await generate(page);
      await goTo(page, "historique");
      await page.locator("#saveToHistory").click();
      await expect(btn).toBeVisible();
      await page.locator(".del-hist-btn").click();
      await expect(btn).toBeHidden();
    }
    expectNoProblems(problems);
  });
}

test("téléphone 390 px : textes de Préparer non coupés", async ({ browser }, info) => {
  test.skip(info.project.name !== "ordinateur", "contexte créé à la main");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "fr-FR", serviceWorkers: "block" });
  const page = await context.newPage();
  const problems2 = watchPage(page);
  await page.goto("index.html");
  // Texte indicatif du champ : tient dans la largeur du champ.
  const placeholderFits = await page.locator("#addPlayerInput").evaluate(el => {
    const style = getComputedStyle(el);
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return ctx.measureText(el.placeholder).width <= room;
  });
  expect(placeholderFits).toBe(true);
  // Option affichée du format : tient dans la liste déroulante.
  const optionFits = await page.locator("#sessionFormat").evaluate(el => {
    const style = getComputedStyle(el);
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 24; // flèche
    return [...el.options].every(o => ctx.measureText(o.textContent).width <= room);
  });
  expect(optionFits).toBe(true);
  expectNoProblems(problems2);
  await context.close();
});
