"use strict";
// Sécurité des données : archivage automatique dans l'historique,
// sauvegarde et restauration (export / import), listes collées.
const { test, expect } = require("@playwright/test");
const {
  shareParam, watchPage, expectNoProblems, goTo, addPlayers, generate, scoreRound, confirmModal
} = require("./helpers");

const PLAYERS = ["Alice", "Bruno", "Chloé", "David", "Emma", "Farid", "Gaëlle", "Hugo"];

let problems;
test.beforeEach(async ({ page }) => {
  problems = watchPage(page);
});

/** Nombre d'entrées de l'historique Rotation, lu dans le stockage (`key` : clé exacte). */
const historyLength = (page, key = "pb_history") =>
  page.evaluate(k => JSON.parse(localStorage.getItem(k) || "[]").length, key);

async function newSession(page) {
  await goTo(page, "preparer");
  await page.locator("#newSessionBtn").click();
  await expect(page.locator("#modalOverlay")).toContainText("rangée automatiquement dans l'historique");
  await confirmModal(page);
}

test.describe("archivage automatique", () => {
  test("Rotation : nouvelle session, la précédente est rangée une seule fois", async ({ page }) => {
    await page.goto("index.html");
    await addPlayers(page, PLAYERS);
    await generate(page);

    // Sans score complet : rien n'est rangé.
    await page.locator("#schedule .round:not([hidden]) .score-input").first().fill("11");
    await newSession(page);
    expect(await historyLength(page)).toBe(0);

    // Avec un score complet : rangée, une seule fois.
    await generate(page);
    await scoreRound(page, 0);
    await newSession(page);
    expect(await historyLength(page)).toBe(1);
    await expect(page.locator("#appToast")).toContainText("rangée dans l'historique");

    // On recharge cette session, on la continue, puis nouvelle session :
    // son entrée est mise à jour, pas dupliquée.
    await generate(page);
    await scoreRound(page, 0);
    await goTo(page, "historique");
    await page.locator(".load-hist-btn").first().click();
    expect(await historyLength(page)).toBe(2); // la session du jour, rangée avant le chargement
    await scoreRound(page, 1);
    await newSession(page);
    expect(await historyLength(page)).toBe(2);
    const sids = await page.evaluate(() => JSON.parse(localStorage.getItem("pb_history")).map(it => it.state.sid));
    expect(new Set(sids).size).toBe(2);
    expectNoProblems(problems);
  });

  test("Rotation : ouvrir un lien de partage range d'abord la session en cours", async ({ page }) => {
    await page.goto("index.html");
    await addPlayers(page, PLAYERS);
    await generate(page);
    await scoreRound(page, 0);
    await page.goto(`index.html?d=${shareParam({ p: "Antoine\nJulien\nMarc\nSophie", c: 1, r: 3, s: "partage", sid: "lien-1" })}`);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("pb_autosave")).p)).toContain("Antoine");
    expect(await historyLength(page)).toBe(1);
    const archived = await page.evaluate(() => JSON.parse(localStorage.getItem("pb_history"))[0].state.p);
    expect(archived).toContain("Alice");
    expectNoProblems(problems);
  });

  test("démo : la session de démo n'atteint jamais le vrai historique", async ({ page }) => {
    await page.goto("index.html?demo=1");
    await newSession(page); // la démo a 3 tours notés : elle est rangée... dans l'historique de démo
    expect(await historyLength(page, "pb_demo:pb_history")).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem("pb_history"))).toBeNull();
    expectNoProblems(problems);
  });

  test("Tournoi : nouvelles poules et lien de partage rangent le tournoi en cours", async ({ page }) => {
    await page.goto("tournoi.html");
    await page.locator("#addTeamInput").fill("A & B; C & D; E & F; G & H");
    await page.locator("#addTeamInput").press("Enter");
    await page.locator("#generatePools").click();
    const first = page.locator("#poolsContainer .score-input");
    await first.nth(0).fill("11");
    await first.nth(1).fill("4");

    await goTo(page, "preparer");
    await page.locator("#generatePools").click();
    await expect(page.locator("#modalOverlay")).toContainText("rangé automatiquement dans l'historique");
    await confirmModal(page);
    expect(await historyLength(page, "pb_tournament_history")).toBe(1);

    // Le nouveau tournoi, noté à son tour, est rangé à l'ouverture d'un lien.
    await page.locator("#poolsContainer .score-input").nth(0).fill("11");
    await page.locator("#poolsContainer .score-input").nth(1).fill("9");
    const url = await page.evaluate(() => buildTournamentShareableUrl());
    await page.locator("#poolsContainer .score-input").nth(1).fill("2");
    await page.goto(url.replace(/^.*\/tournoi\.html/, "tournoi.html"));
    await expect(page.locator("#poolsContainer .match-card").first()).toBeVisible();
    expect(await historyLength(page, "pb_tournament_history")).toBe(2);
    expectNoProblems(problems);
  });
});
