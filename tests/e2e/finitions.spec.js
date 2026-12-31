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

// ---------------------------------------------------------------------------
// Calcul du planning dans un Web Worker (js/app/schedule-runner.js)
// ---------------------------------------------------------------------------

const TWELVE = ["Alice", "Bruno", "Chloé", "David", "Emma", "Farid", "Gaëlle", "Hugo", "Inès", "Jules", "Karim", "Léa"];

/** Compte les workers créés par la page. */
async function countWorkers(page) {
  await page.addInitScript(() => {
    window.__workers = 0;
    const Original = window.Worker;
    if (!Original) return;
    window.Worker = class extends Original {
      constructor(...args) { super(...args); window.__workers++; }
    };
  });
}

/** Planning affiché comparé au même calcul fait directement dans la page. */
function sameAsDirect(page) {
  return page.evaluate(() => {
    const i = window.__PB_SCHEDULE_INPUTS__;
    const direct = scheduleRotations(i.players, i.numCourts, i.numRounds, i.seedText, i.options, window.__PB_PRESENCE__, [], window.__PB_LEVELS__, buildPriorCounts(getPreviousSessionsMemory()));
    const shown = window.__PB_LAST_RESULT__;
    return JSON.stringify([direct.rounds, direct.benches]) === JSON.stringify([shown.rounds, shown.benches]);
  });
}

test("worker : le planning est calculé hors de la page, identique au calcul direct", async ({ page }) => {
  await countWorkers(page);
  await page.goto("index.html");
  await addPlayers(page, TWELVE);
  await step(page, "courts", 1);
  await generate(page);
  expect(await page.evaluate(() => window.__workers)).toBe(1);
  expect(await sameAsDirect(page)).toBe(true);
  expectNoProblems(problems);
});

test("worker : barre de progression et « Annuler » qui ne change rien", async ({ page }) => {
  await page.goto("index.html");
  const many = Array.from({ length: 40 }, (_, i) => `Joueur ${i + 1}`);
  await addPlayers(page, many);
  await page.locator("#courts").fill("10");
  await page.locator("#courts").press("Tab");
  await page.locator("#rounds").fill("50");
  await page.locator("#rounds").press("Tab");
  const seedBefore = await page.locator("#seed").inputValue();
  await page.locator("#generate").click();
  await expect(page.locator("#modalOverlay")).toContainText("barre de progression");
  await page.locator("#modalConfirmBtn").click();

  const box = page.locator("#scheduleProgress");
  await expect(box).toBeVisible();
  await expect(page.locator("#scheduleProgressText")).toContainText(/tour \d+ sur 50/);
  // La page répond pendant le calcul.
  expect(await page.evaluate(() => 1 + 1)).toBe(2);
  await page.locator("#scheduleCancelBtn").click();
  await expect(box).toBeHidden();
  await expect(page.locator("#appToast")).toContainText("Calcul annulé");
  await expect(page.locator('[data-screen="preparer"]')).toBeVisible();
  expect(await page.evaluate(() => window.__PB_LAST_RESULT__)).toBeNull();
  expect(await page.locator("#seed").inputValue()).toBe(seedBefore);
  await expect(page.locator("#generate")).toBeEnabled();
  expectNoProblems(problems);
});

test("sans Worker (vieux navigateur) : calcul dans la page, même planning", async ({ page }) => {
  await page.addInitScript(() => { delete window.Worker; });
  await page.goto("index.html");
  await addPlayers(page, TWELVE);
  await step(page, "courts", 1);
  await generate(page);
  expect(await sameAsDirect(page)).toBe(true);
  expectNoProblems(problems);
});

test("page ouverte en file:// : calcul dans la page, sans erreur", async ({ page }, info) => {
  test.skip(info.project.name !== "ordinateur", "une fois suffit");
  await countWorkers(page);
  const { pathToFileURL } = require("url");
  await page.goto(pathToFileURL(require("path").join(__dirname, "..", "..", "index.html")).href);
  await addPlayers(page, TWELVE);
  await generate(page);
  expect(await page.evaluate(() => window.__workers)).toBe(0);
  expect(await sameAsDirect(page)).toBe(true);
  expectNoProblems(problems);
});
