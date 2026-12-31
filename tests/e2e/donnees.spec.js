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

// ---------------------------------------------------------------------------
// Export / import (menu ⋮, js/shared/backup.js)
// ---------------------------------------------------------------------------

test.describe("sauvegarde et restauration", () => {
  // Pas de feuille de partage native dans les tests : on vérifie le
  // téléchargement de secours.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      delete Navigator.prototype.share;
      delete Navigator.prototype.canShare;
    });
  });

  async function exportFile(page) {
    await page.locator("#moreMenuBtn").click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#exportDataBtn").click()]);
    expect(download.suggestedFilename()).toMatch(/^jf-pickleball-sauvegarde-\d{4}-\d{2}-\d{2}\.json$/);
    const fs = require("fs");
    return fs.readFileSync(await download.path(), "utf8");
  }

  async function importFile(page, text, name = "sauvegarde.json") {
    await page.locator("#moreMenuBtn").click();
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#importDataBtn").click()]);
    await chooser.setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text, "utf8") });
  }

  test("exporter puis importer sur un autre appareil (fusion), puis remplacer", async ({ page, browser }) => {
    await page.goto("index.html");
    await addPlayers(page, PLAYERS);
    await generate(page);
    await scoreRound(page, 0);
    await newSession(page); // une session dans l'historique
    const text = await exportFile(page);
    const backup = JSON.parse(text);
    expect(backup).toMatchObject({ app: "jf-pickleball", format: 1 });
    expect(backup.data.rotationHistory).toHaveLength(1);

    // Autre appareil, avec sa propre session en cours.
    const other = await browser.newContext({ locale: "fr-FR", serviceWorkers: "block" });
    const page2 = await other.newPage();
    const problems2 = watchPage(page2);
    await page2.goto("index.html");
    await addPlayers(page2, ["Zoé", "Yann", "Xavier", "Willy"]);
    await importFile(page2, text);
    await expect(page2.locator("#modalOverlay")).toContainText("Historique des sessions : 1 session");
    await confirmModal(page2); // Fusionner
    await expect(page2.locator("#appToast")).toContainText("Sauvegarde fusionnée");
    expect(await historyLength(page2)).toBe(1);
    await goTo(page2, "preparer");
    await expect(page2.locator('#playerChips .chip[data-player="Zoé"]')).toBeVisible(); // session de l'appareil gardée

    // Remplacer : tout vient de la sauvegarde, après une seconde confirmation.
    await importFile(page2, text);
    await page2.locator("#modalAltBtn").click();
    await expect(page2.locator("#modalOverlay")).toContainText("Remplacer toutes les données");
    await confirmModal(page2);
    await expect(page2.locator("#appToast")).toContainText("Données remplacées");
    await goTo(page2, "preparer");
    await expect(page2.locator('#playerChips .chip[data-player="Alice"]')).toBeVisible();
    await expect(page2.locator('#playerChips .chip[data-player="Zoé"]')).toHaveCount(0);
    expectNoProblems(problems2);
    await other.close();
    expectNoProblems(problems);
  });

  test("fichier refusé : message clair, rien n'est modifié", async ({ page }) => {
    await page.goto("index.html");
    await addPlayers(page, PLAYERS.slice(0, 4));
    const before = await page.evaluate(() => JSON.stringify(localStorage));
    await importFile(page, "{\"app\":\"autre\"}", "pas-une-sauvegarde.json");
    await expect(page.locator("#modalOverlay")).toContainText("n'est pas une sauvegarde JF Pickleball");
    await page.locator("#modalConfirmBtn").click();
    await importFile(page, JSON.stringify({ app: "jf-pickleball", format: 9, data: {} }));
    await expect(page.locator("#modalOverlay")).toContainText("version plus récente");
    await page.locator("#modalConfirmBtn").click();
    // Annuler au résumé : rien non plus.
    await importFile(page, JSON.stringify({ app: "jf-pickleball", format: 1, data: { groups: [{ id: 1, name: "Jeudi", players: ["Yann"] }] } }));
    await expect(page.locator("#modalOverlay")).toContainText("Groupes de joueurs : 1");
    await page.locator("#modalCancelBtn").click();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(before);
    expectNoProblems(problems);
  });

  test("Tournoi : la même sauvegarde s'exporte et se réimporte depuis la page Tournoi", async ({ page }) => {
    await page.goto("tournoi.html");
    await page.locator("#addTeamInput").fill("A & B; C & D; E & F; G & H");
    await page.locator("#addTeamInput").press("Enter");
    await page.locator("#generatePools").click();
    await page.locator("#poolsContainer .score-input").nth(0).fill("11");
    await page.locator("#poolsContainer .score-input").nth(1).fill("6");
    const text = await exportFile(page);
    expect(JSON.parse(text).data.tournament.tournament.pools.length).toBeGreaterThan(0);

    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await importFile(page, text);
    await expect(page.locator("#modalOverlay")).toContainText("Tournoi en cours : 4 équipes");
    await confirmModal(page);
    await expect(page.locator("#appToast")).toContainText("Sauvegarde fusionnée");
    await expect(page.locator("#poolsContainer .score-input").nth(0)).toHaveValue("11");
    expectNoProblems(problems);
  });
});

// ---------------------------------------------------------------------------
// Stockage persistant (navigator.storage.persist) après le premier vrai enregistrement
// ---------------------------------------------------------------------------

test.describe("stockage persistant", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__persistCalls = 0;
      const storage = navigator.storage || {};
      Object.defineProperty(navigator, "storage", {
        configurable: true,
        value: Object.assign(Object.create(Object.getPrototypeOf(storage)), {
          estimate: storage.estimate?.bind(storage),
          persisted: async () => false,
          persist: async () => { window.__persistCalls++; return true; }
        })
      });
    });
  });
  const calls = (page) => page.evaluate(() => window.__persistCalls);

  test("demandé une seule fois, au premier enregistrement, jamais en démo", async ({ page }) => {
    await page.goto("index.html");
    expect(await calls(page)).toBe(0); // simple ouverture : rien d'enregistré
    await addPlayers(page, PLAYERS.slice(0, 4));
    await expect.poll(() => calls(page)).toBe(1);
    await generate(page);
    await scoreRound(page, 0);
    expect(await calls(page)).toBe(1);

    // La démo enregistre sa session fictive dès l'ouverture : pas de demande.
    await page.goto("index.html?demo=1");
    await expect(page.locator(".demo-banner")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("pb_demo:pb_autosave"))).not.toBeNull();
    expect(await calls(page)).toBe(0);
    expectNoProblems(problems);
  });
});

// ---------------------------------------------------------------------------
// Liste collée depuis WhatsApp (js/shared/paste-clean.js)
// ---------------------------------------------------------------------------

/** Colle `text` dans le champ, comme Ctrl+V (événement paste avec presse-papiers). */
function paste(locator, text) {
  return locator.evaluate((el, t) => {
    el.focus();
    const data = new DataTransfer();
    data.setData("text/plain", t);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}

const WHATSAPP_LIST = "Qui vient samedi ?\n1. Jean-Marc\n2) Léa 2 👍\n- O'Brien ✅\n3 - Paul 🎾";

test.describe("liste collée", () => {
  test("Rotation : liste WhatsApp nettoyée au collage, « Annuler » remet le texte brut", async ({ page }) => {
    await page.goto("index.html");
    const input = page.locator("#addPlayerInput");
    await paste(input, WHATSAPP_LIST);
    await expect(input).toHaveValue("Jean-Marc, Léa 2, O'Brien, Paul");
    await expect(page.locator("#appToast")).toContainText("Liste nettoyée : 4 noms");
    await input.press("Enter");
    await expect(page.locator("#playerChips .chip")).toHaveCount(4);
    await expect(page.locator('#playerChips .chip[data-player="Léa 2"]')).toBeVisible();

    // Annuler : le texte collé revient tel quel (lignes séparées par des virgules).
    await paste(input, "1. Zoé 👍\n2. Yann");
    await expect(input).toHaveValue("Zoé, Yann");
    await page.locator("#appToast .toast-action").click();
    await expect(input).toHaveValue("1. Zoé 👍, 2. Yann");
    expectNoProblems(problems);
  });

  test("Rotation : un nom tapé au clavier n'est jamais modifié", async ({ page }) => {
    await page.goto("index.html");
    const input = page.locator("#addPlayerInput");
    for (const name of ["Jean-Marc", "Léa 2", "O'Brien", "1. Max"]) {
      await input.pressSequentially(name);
      await input.press("Enter");
    }
    for (const name of ["Jean-Marc", "Léa 2", "O'Brien", "1. Max"]) {
      await expect(page.locator(`#playerChips .chip[data-player="${name}"]`)).toBeVisible();
    }
    expectNoProblems(problems);
  });

  test("Tournoi : joueurs individuels collés depuis des messages WhatsApp", async ({ page }) => {
    await page.goto("tournoi.html");
    const area = page.locator("#individualPlayers");
    await area.scrollIntoViewIfNeeded().catch(() => {});
    await paste(area, "[12/07/2026 18:30] Jean-Marc: Qui vient samedi ?\n[12/07/2026 18:31] Léa: moi 👍\n12/07/2026 18:32 - Paul: présent");
    await expect(area).toHaveValue("Jean-Marc\nLéa\nPaul");
    expectNoProblems(problems);
  });
});
