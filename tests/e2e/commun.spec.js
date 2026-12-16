"use strict";
// Éléments communs aux deux pages : Content-Security-Policy, apparence,
// fonctionnement hors ligne.
const { test, expect } = require("@playwright/test");
const { watchPage, expectNoProblems, expectNoHorizontalScroll } = require("./helpers");

for (const pageName of ["index.html", "tournoi.html"]) {
  test(`${pageName} : CSP active, aucun blocage ni erreur au chargement`, async ({ page }) => {
    const problems = watchPage(page);
    const response = await page.goto(pageName);
    expect(response.ok()).toBe(true);
    await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
    // Un script injecté dans la page doit être bloqué par la CSP.
    const injected = await page.evaluate(() => new Promise(resolve => {
      document.addEventListener("securitypolicyviolation", () => resolve("bloqué"), { once: true });
      const s = document.createElement("script");
      s.textContent = "window.__injected = true;";
      document.head.append(s);
      setTimeout(() => resolve(window.__injected ? "exécuté" : "bloqué"), 500);
    }));
    expect(injected).toBe("bloqué");
    expectNoProblems(problems, [/Content Security Policy/]);
  });

  test(`${pageName} : identités visuelles et thème clair/sombre`, async ({ page }) => {
    const problems = watchPage(page);
    await page.goto(pageName);
    for (const skin of ["nuit", "plein-air", "score"]) {
      await page.locator("#moreMenuBtn").click();
      await page.locator(`[data-skin-choice="${skin}"]`).click();
      await expect(page.locator("html")).toHaveAttribute("data-skin", skin);
      await page.keyboard.press("Escape");
      await expectNoHorizontalScroll(page);
    }
    await page.locator("#moreMenuBtn").click();
    const before = await page.locator("html").getAttribute("data-theme");
    await page.locator("#themeToggleBtn").click();
    expect(await page.locator("html").getAttribute("data-theme")).not.toBe(before);
    expectNoProblems(problems);
  });
}

test("démo : joueurs fictifs sur les deux pages, vraies données intactes en sortant", async ({ page }) => {
  const problems = watchPage(page);
  await page.goto("index.html");
  // Vraie session de l'appareil.
  await page.locator("#addPlayerInput").fill("Vrai1, Vrai2, Vrai3, Vrai4");
  await page.locator("#addPlayerInput").press("Enter");
  await expect(page.locator("#playerChips .chip")).toHaveCount(4);
  const realSave = await page.evaluate(() => localStorage.getItem("pb_autosave"));

  // Lancement depuis le menu ⋮.
  await page.locator("#moreMenuBtn").click();
  await page.locator("#demoMenuBtn").click();
  await expect(page.locator(".demo-banner")).toBeVisible();
  await expect(page).not.toHaveURL(/demo=1/);
  await page.locator('[data-screen-tab="preparer"]').click();
  await expect(page.locator("#playerChips .chip")).toHaveCount(10);
  await page.locator('[data-screen-tab="jouer"]').click();
  await expect(page.locator('#schedule .round[data-round="0"] .score-input').first()).toHaveValue("11");
  expect(await page.evaluate(() => localStorage.getItem("pb_autosave"))).toBe(realSave);

  // La démo suit la navigation vers le Tournoi.
  await page.goto("tournoi.html");
  await expect(page.locator(".demo-banner")).toBeVisible();
  await expect(page.locator("#teamChips .chip")).toHaveCount(8);

  // Quitter la démo : retour aux vraies données, plus aucune donnée de démo.
  await page.locator("#leaveDemoBtn").click();
  await expect(page.locator(".demo-banner")).toHaveCount(0);
  await expect(page.locator("#teamChips .chip")).toHaveCount(0);
  await page.goto("index.html");
  await expect(page.locator(".demo-banner")).toHaveCount(0);
  await page.locator('[data-screen-tab="preparer"]').click();
  await expect(page.locator("#playerChips .chip")).toHaveCount(4);
  await expect(page.locator('#playerChips .chip[data-player="Vrai1"]')).toBeVisible();
  const leftovers = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("pb_demo:")));
  expect(leftovers).toEqual([]);
  expectNoProblems(problems);
});

test("démo : « Annuler » après une suppression dans l'historique ne touche pas les vraies données", async ({ page }) => {
  const problems = watchPage(page);
  await page.goto("index.html?demo=1");
  await page.locator('[data-screen-tab="historique"]').click();
  await page.locator("#saveToHistory").click();
  await page.locator(".del-hist-btn").click();
  await expect(page.locator(".load-hist-btn")).toHaveCount(0);
  await page.locator("#appToast .toast-action").click();
  await expect(page.locator(".load-hist-btn")).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem("pb_history"))).toBeNull();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("pb_demo:pb_history")).length)).toBe(1);
  expectNoProblems(problems);
});

test("démo : proposée quand la liste de joueurs est vide", async ({ page }) => {
  await page.goto("index.html");
  await page.locator("#tryDemoBtn").click();
  await expect(page.locator(".demo-banner")).toBeVisible();
  await expect(page.locator("#tryDemoBtn")).toHaveCount(0);
});

test.describe("hors ligne", () => {
  test.use({ serviceWorkers: "allow" });

  test("service worker installé : l'app se recharge sans réseau", async ({ page, context }) => {
    const problems = watchPage(page);
    await page.goto("index.html");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload(); // désormais contrôlée par le service worker
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator("#generate")).toBeVisible();
    // La librairie d'export, chargée à la demande, vient elle aussi du cache.
    expect(await page.evaluate(() => loadHtml2Canvas().then(fn => typeof fn))).toBe("function");
    await page.goto("tournoi.html");
    await expect(page.locator("#generatePools")).toBeVisible();
    await context.setOffline(false);
    expectNoProblems(problems);
  });

  test("nouvelle version publiée : bannière « Recharger », jamais de rechargement automatique", async ({ page }) => {
    const problems = watchPage(page);
    await page.goto("index.html");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    // Première installation : pas de bannière.
    await expect(page.locator("#updateBanner")).toHaveCount(0);

    // Une saisie en cours, puis publication d'une nouvelle version.
    await page.locator("#addPlayerInput").fill("Saisie en cours");
    await page.evaluate(async (v) => {
      await fetch(`/__test/sw-version?v=${v}`);
      const reg = await navigator.serviceWorker.getRegistration();
      await reg.update();
    }, `t${Date.now()}`);

    const banner = page.locator("#updateBanner");
    await expect(banner).toContainText("Nouvelle version disponible");
    // Pas de rechargement automatique : la saisie est toujours là.
    await expect(page.locator("#addPlayerInput")).toHaveValue("Saisie en cours");

    // « Plus tard » masque la bannière ; une nouvelle mise à jour la ramène.
    await banner.getByRole("button", { name: "Plus tard" }).click();
    await expect(banner).toHaveCount(0);
    await page.evaluate(async (v) => {
      await fetch(`/__test/sw-version?v=${v}`);
      await (await navigator.serviceWorker.getRegistration()).update();
    }, `u${Date.now()}`);
    await expect(banner).toBeVisible();

    // « Recharger » : la page se recharge sur la nouvelle version.
    await Promise.all([page.waitForEvent("load"), banner.getByRole("button", { name: "Recharger" }).click()]);
    await expect(page.locator("#updateBanner")).toHaveCount(0);
    await expect(page.locator("#addPlayerInput")).toHaveValue("");
    expectNoProblems(problems);
  });
});
