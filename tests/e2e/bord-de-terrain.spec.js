"use strict";
// Utilisation au bord du terrain : téléphone et tablette, en portrait comme
// en paysage. Chaque test crée son propre contexte à la taille voulue : il
// ne tourne donc que dans le projet « ordinateur » (inutile de le doubler).
const { test, expect } = require("@playwright/test");
const { watchPage, expectNoProblems, goTo, addPlayers, step, generate, scoreRound, expectNoHorizontalScroll } = require("./helpers");

const PLAYERS = ["Alice", "Bruno", "Chloé", "David", "Emma", "Farid", "Gaëlle", "Hugo", "Inès", "Jules", "Karim", "Léa"];

const VIEWPORTS = {
  "téléphone portrait": { width: 390, height: 844 },
  "téléphone paysage": { width: 844, height: 390 },
  "tablette portrait": { width: 820, height: 1180 },
  "tablette paysage": { width: 1180, height: 820 }
};

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "ordinateur", "contextes créés à la main, une seule fois suffit");
});

/** Nouvelle page tactile à la taille voulue, session de 12 joueurs sur 3 terrains générée. */
async function playScreen(browser, viewport) {
  const context = await browser.newContext({
    viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: "fr-FR", serviceWorkers: "block"
  });
  const page = await context.newPage();
  const problems = watchPage(page);
  await page.goto("index.html");
  await addPlayers(page, PLAYERS);
  await step(page, "courts", 1); // 2 → 3 terrains
  await generate(page);
  return { context, page, problems };
}

/**
 * Zone réellement libre pour le contenu : sous la barre du haut, au-dessus
 * de la barre d'action (.cta-bar) et de la navigation quand elle est en bas.
 */
function freeArea(page) {
  return page.evaluate(() => {
    const top = document.querySelector(".topbar").getBoundingClientRect().bottom;
    const tab = document.querySelector(".tabbar").getBoundingClientRect();
    const cta = document.querySelector('[data-screen="jouer"] .cta-bar').getBoundingClientRect();
    const tabTop = tab.top > innerHeight / 2 && tab.width > innerWidth / 2 ? tab.top : innerHeight;
    return { top, bottom: Math.min(tabTop, cta.top, innerHeight) };
  });
}

/** Rectangles des cartes de match du tour affiché. */
function cardRects(page) {
  return page.locator("#schedule .round:not([hidden]) .match-card").evaluateAll(cards =>
    cards.map(c => { const r = c.getBoundingClientRect(); return { left: r.left, top: r.top, bottom: r.bottom, height: r.height }; }));
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`${name} (${viewport.width}×${viewport.height}) : une carte de match entière visible, rien ne déborde`, async ({ browser }) => {
    const { context, page, problems } = await playScreen(browser, viewport);
    await expectNoHorizontalScroll(page);
    // On fait défiler la première carte juste sous la barre du haut : elle
    // doit alors tenir en entier au-dessus de la barre d'action.
    const area = await freeArea(page);
    const [first] = await cardRects(page);
    await page.evaluate(dy => window.scrollBy(0, dy), first.top - area.top - 4);
    const after = await freeArea(page);
    const [card] = await cardRects(page);
    expect(card.top).toBeGreaterThanOrEqual(after.top - 1);
    expect(card.bottom).toBeLessThanOrEqual(after.bottom + 1);
    expectNoProblems(problems);
    await context.close();
  });
}

test("tablette paysage : les 3 terrains côte à côte, tous visibles sans défiler", async ({ browser }) => {
  const { context, page, problems } = await playScreen(browser, VIEWPORTS["tablette paysage"]);
  const cards = await cardRects(page);
  expect(cards).toHaveLength(3);
  const columns = new Set(cards.map(c => Math.round(c.left)));
  expect(columns.size).toBeGreaterThanOrEqual(2);
  const area = await freeArea(page);
  for (const c of cards) {
    expect(c.top).toBeGreaterThanOrEqual(area.top - 1);
    expect(c.bottom).toBeLessThanOrEqual(area.bottom + 1);
  }
  expectNoProblems(problems);
  await context.close();
});

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`${name} : le message temporaire ne recouvre jamais la barre d'action`, async ({ browser }) => {
    const { context, page, problems } = await playScreen(browser, viewport);
    const check = async () => {
      const toast = page.locator("#appToast");
      await expect(toast).toBeVisible();
      const overlap = await page.evaluate(() => {
        const t = document.getElementById("appToast").getBoundingClientRect();
        const c = document.querySelector('[data-screen="jouer"] .cta-bar').getBoundingClientRect();
        return Math.min(t.bottom, c.bottom) - Math.max(t.top, c.top) > 0 && Math.min(t.right, c.right) - Math.max(t.left, c.left) > 0;
      });
      expect(overlap).toBe(false);
    };
    // « 10 tours générés » juste après la génération...
    await check();
    // ... et encore après un défilement jusqu'en bas (la barre d'action est collante).
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.evaluate(() => showToast("Message de test", 5000));
    await check();
    expectNoProblems(problems);
    await context.close();
  });
}

// ---------------------------------------------------------------------------
// Écran maintenu allumé (Wake Lock) sur Jouer tant que ce n'est pas fini
// ---------------------------------------------------------------------------

/**
 * Remplace navigator.wakeLock par une imitation qui compte les verrous
 * actifs. Comme un vrai navigateur, elle libère le verrou quand la page passe
 * en arrière-plan. `refuse` : chaque demande échoue (refus, batterie faible...).
 */
function fakeWakeLock(refuse = false) {
  return ({ refuse }) => {
    const log = { requests: 0, active: 0 };
    window.__wakeLog = log;
    let hidden = false;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    window.__setHidden = (h) => { hidden = h; document.dispatchEvent(new Event("visibilitychange")); };
    const live = new Set();
    const makeSentinel = () => {
      const target = new EventTarget();
      let released = false;
      target.released = false;
      target.release = async () => {
        if (released) return;
        released = true; target.released = true; live.delete(target); log.active--;
        target.dispatchEvent(new Event("release"));
      };
      return target;
    };
    document.addEventListener("visibilitychange", () => { if (hidden) [...live].forEach(s => s.release()); });
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: {
        request: async (type) => {
          log.requests++;
          if (refuse || type !== "screen" || hidden) throw new DOMException("refusé", "NotAllowedError");
          const s = makeSentinel(); live.add(s); log.active++;
          return s;
        }
      }
    });
  };
}

async function wakePage(browser, url, refuse = false) {
  const context = await browser.newContext({ viewport: VIEWPORTS["téléphone portrait"], hasTouch: true, isMobile: true, locale: "fr-FR", serviceWorkers: "block" });
  const page = await context.newPage();
  const problems = watchPage(page);
  await page.addInitScript(fakeWakeLock(), { refuse });
  await page.goto(url);
  return { context, page, problems };
}
const wake = (page) => page.evaluate(() => ({ ...window.__wakeLog }));

test("Rotation : écran maintenu allumé sur Jouer tant que la session n'est pas finie", async ({ browser }) => {
  const { context, page, problems } = await wakePage(browser, "index.html");
  await addPlayers(page, PLAYERS.slice(0, 4));
  await step(page, "rounds", -1, 8); // 10 → 2 tours
  expect((await wake(page)).active).toBe(0); // écran Préparer : rien
  await generate(page);
  await expect.poll(async () => (await wake(page)).active).toBe(1);

  // Autre écran : libéré ; retour sur Jouer : repris.
  await goTo(page, "classement");
  await expect.poll(async () => (await wake(page)).active).toBe(0);
  await goTo(page, "jouer");
  await expect.poll(async () => (await wake(page)).active).toBe(1);

  // Arrière-plan : le navigateur libère le verrou ; au retour, il est redemandé.
  await page.evaluate(() => window.__setHidden(true));
  await expect.poll(async () => (await wake(page)).active).toBe(0);
  await page.evaluate(() => window.__setHidden(false));
  await expect.poll(async () => (await wake(page)).active).toBe(1);

  // Tous les scores saisis : session finie, écran libéré.
  await scoreRound(page, 0);
  await scoreRound(page, 1);
  await expect.poll(async () => (await wake(page)).active).toBe(0);
  expectNoProblems(problems);
  await context.close();
});

test("Tournoi : écran maintenu allumé sur Jouer pendant le tournoi", async ({ browser }) => {
  const { context, page, problems } = await wakePage(browser, "tournoi.html");
  await page.locator("#addTeamInput").fill("A & B; C & D; E & F; G & H");
  await page.locator("#addTeamInput").press("Enter");
  await page.locator("#generatePools").click();
  await expect(page.locator('[data-screen="jouer"]')).toBeVisible();
  await expect.poll(async () => (await wake(page)).active).toBe(1);
  await goTo(page, "preparer");
  await expect.poll(async () => (await wake(page)).active).toBe(0);
  expectNoProblems(problems);
  await context.close();
});

test("Wake Lock refusé par le navigateur : aucune erreur, l'app continue", async ({ browser }) => {
  const { context, page, problems } = await wakePage(browser, "index.html", true);
  await addPlayers(page, PLAYERS.slice(0, 4));
  await generate(page);
  await expect.poll(async () => (await wake(page)).requests).toBeGreaterThan(0);
  expect((await wake(page)).active).toBe(0);
  await scoreRound(page, 0);
  expectNoProblems(problems);
  await context.close();
});

test("téléphone paysage : toutes les entrées du menu ⋮ restent atteignables", async ({ browser }) => {
  const context = await browser.newContext({ viewport: VIEWPORTS["téléphone paysage"], hasTouch: true, isMobile: true, locale: "fr-FR", serviceWorkers: "block" });
  const page = await context.newPage();
  const problems = watchPage(page);
  await page.goto("index.html");
  await page.locator("#moreMenuBtn").click();
  const last = page.locator("#resetAllBtn");
  await last.scrollIntoViewIfNeeded();
  const box = await last.boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(VIEWPORTS["téléphone paysage"].height);
  expectNoProblems(problems);
  await context.close();
});
