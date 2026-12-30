"use strict";
// Parcours du mode Tournoi (tournoi.html), dans un vrai navigateur.
const { test, expect } = require("@playwright/test");
const { shareParam, watchPage, expectNoProblems, goTo, expectNoHorizontalScroll, confirmModal } = require("./helpers");

const TEAMS = ["Alice & Bob", "Chloé & David", "Émilie & Farid", "Gaël & Hana", "Inès & Jules", "Karim & Lou", "Mia & Noé", "Oscar & Paul"];

let problems;
test.beforeEach(async ({ page }) => {
  problems = watchPage(page);
  await page.goto("tournoi.html");
});

/** Ajoute les équipes d'un coup (séparées par des points-virgules). */
async function addTeams(page, teams) {
  await page.locator("#addTeamInput").fill(teams.join("; "));
  await page.locator("#addTeamInput").press("Enter");
  await expect(page.locator("#teamChips .chip")).toHaveCount(teams.length);
}

/**
 * Remplit, un par un, les champs de score modifiables encore vides d'un
 * conteneur (11 pour l'équipe A, 6 pour l'équipe B). La page se redessine
 * au fil de la saisie (un tour de tableau complet passe en lecture seule et
 * le suivant apparaît) : on recherche donc le premier champ vide à chaque fois.
 */
async function fillScores(page, container) {
  for (let guard = 0; guard < 200; guard++) {
    const next = await page.locator(`${container} .score-input:not([readonly])`).evaluateAll(els => {
      const i = els.findIndex(e => e.value === "");
      return i === -1 ? null : { i, side: els[i].dataset.side || els[i].dataset.team };
    });
    if (!next) return;
    await page.locator(`${container} .score-input:not([readonly])`).nth(next.i).fill(next.side === "a" || next.side === "1" ? "11" : "6");
  }
}

/** Joue un tableau (phase finale ou consolante) jusqu'au bout. */
const playBracket = fillScores;

test("tournoi complet : poules, renommage, forfait, phase finale, consolante, classement final", async ({ page }) => {
  await addTeams(page, TEAMS);
  await page.locator("#generatePools").click();
  await expect(page.locator("#poolsContainer .pool-card")).toHaveCount(2);
  await fillScores(page, "#poolsContainer");

  // Renommage et forfait, depuis les classements de poule.
  await goTo(page, "classement");
  await expect(page.locator("#poolStandingsContainer tbody tr")).toHaveCount(TEAMS.length);
  await page.locator("#poolStandingsContainer .team-rename-btn").first().click();
  await page.locator(".team-rename-input").fill("Les Invincibles");
  await page.locator(".team-rename-input").press("Enter");
  await expect(page.locator("#poolStandingsContainer")).toContainText("Les Invincibles");
  await page.locator("#poolStandingsContainer .team-forfeit-btn").last().click();
  await confirmModal(page);
  await expect(page.locator("#poolStandingsContainer tr.forfeited")).toHaveCount(1);

  // Phase finale.
  await goTo(page, "jouer");
  await page.locator('.stage-tab[data-stage="finale"]').click();
  await page.locator("#generateFinalPhase").click();
  await expect(page.locator("#finalPhaseContainer .match-card").first()).toBeVisible();
  await playBracket(page, "#finalPhaseContainer");

  // Consolante (équipes non qualifiées).
  await page.locator('.stage-tab[data-stage="classement"]').click();
  await page.locator("#generateConsolationPhase").click();
  await playBracket(page, "#consolationPhaseContainer");

  await goTo(page, "classement");
  await expect(page.locator("#finalRankingContainer tbody tr")).toHaveCount(TEAMS.length);
  await expect(page.locator("#finalRankingContainer")).toContainText("Les Invincibles");

  // Export en image (html2canvas chargé à ce moment-là seulement).
  expect(await page.evaluate(() => typeof window.html2canvas)).toBe("undefined");
  await page.locator("#exportFinalRankingPng").click();
  await expect(page.locator("#modalImagePreview")).toHaveAttribute("src", /^data:image\/png;base64,/);
  await page.locator("#modalOverlay").getByRole("button", { name: "Fermer" }).click();
  await expect(page.locator("#modalOverlay")).toBeHidden();
  for (const screen of ["preparer", "jouer", "classement", "historique"]) {
    await goTo(page, screen);
    await expectNoHorizontalScroll(page);
  }
  expectNoProblems(problems);
});

test("Annuler : équipe retirée (avec son niveau)", async ({ page }) => {
  await addTeams(page, TEAMS.slice(0, 3));
  await page.locator("#teamChips .chip").nth(1).click();
  await page.locator('#teamSheet .lvl[data-level="5"]').click();
  await page.locator("#teamSheetRemove").click();
  await expect(page.locator("#teamChips .chip")).toHaveCount(2);
  await page.locator("#appToast .toast-action").click();
  await expect(page.locator("#teamChips .chip")).toHaveCount(3);
  await expect(page.locator("#teamChips .chip").nth(1)).toContainText("Chloé & David");
  await expect(page.locator("#teamChips .chip").nth(1).locator(".lv i.on")).toHaveCount(5);
  expectNoProblems(problems);
});

/** Poules jouées puis phase finale tirée (8 équipes, 2 poules, 2 qualifiés par poule). */
async function tournamentWithFinal(page) {
  await addTeams(page, TEAMS);
  await page.locator("#generatePools").click();
  await fillScores(page, "#poolsContainer");
  await goTo(page, "jouer");
  await page.locator('.stage-tab[data-stage="finale"]').click();
  await page.locator("#generateFinalPhase").click();
  await expect(page.locator("#finalPhaseContainer .match-card").first()).toBeVisible();
}

/** Le premier de la poule A perd désormais tous ses matchs (les qualifiés changent). */
async function demoteLeaderOfPoolA(page) {
  await page.locator('.stage-tab[data-stage="poules"]').click();
  const edits = await page.evaluate(() => {
    const pool = window.__PT_TOURNAMENT__.pools[0];
    const leader = computePoolStandings(pool)[0].team.id;
    const out = [];
    pool.rounds.forEach((matches, r) => matches.forEach((m, k) => {
      if (!m.bye && (m.a.id === leader || m.b.id === leader)) out.push({ r, k, leaderIsA: m.a.id === leader });
    }));
    return out;
  });
  for (const { r, k, leaderIsA } of edits) {
    const input = side => page.locator(`#poolsContainer .score-input[data-pool="0"][data-round="${r}"][data-match="${k}"][data-side="${side}"]`);
    await input("a").fill(leaderIsA ? "0" : "11");
    await input("b").fill(leaderIsA ? "11" : "0");
  }
}

test("qualifiés changés sans score de tableau : avertissement puis mise à jour de la phase finale", async ({ page }) => {
  await tournamentWithFinal(page);
  await expect(page.locator("#bracketStaleWarnings .callout")).toHaveCount(0);
  await demoteLeaderOfPoolA(page);

  const warning = page.locator('#bracketStaleWarnings [data-stale-phase="finalPhase"]');
  await expect(warning).toContainText("Aucun score");
  await warning.locator("button").click();
  await expect(page.locator("#modalOverlay")).toBeHidden(); // pas de confirmation : rien à perdre
  await expect(page.locator("#appToast")).toContainText("Phase finale mise à jour");
  await expect(page.locator('#bracketStaleWarnings [data-stale-phase="finalPhase"]')).toHaveCount(0);
  expect(await page.evaluate(() => {
    const t = window.__PT_TOURNAMENT__;
    return JSON.stringify(t.finalPhase.seeding) === JSON.stringify(seedQualifiedTeams(t.pools, t.qualifiersPerPool, new Set()).map(team => team.id));
  })).toBe(true);
  expectNoProblems(problems);
});

test("qualifiés changés avec des scores de tableau : jamais de reconstruction sans confirmation", async ({ page }) => {
  await tournamentWithFinal(page);
  await page.locator("#finalPhaseContainer .bracket-score-input:not([readonly])").first().fill("11");
  const seedingBefore = await page.evaluate(() => JSON.stringify(window.__PT_TOURNAMENT__.finalPhase.seeding));
  await demoteLeaderOfPoolA(page);

  const warning = page.locator('#bracketStaleWarnings [data-stale-phase="finalPhase"]');
  await expect(warning).toContainText("effacera");
  // Annuler : rien ne change.
  await warning.locator("button").click();
  await expect(page.locator("#modalOverlay")).toBeVisible();
  await expect(page.locator("#modalMessage")).toContainText("scores déjà saisis");
  await page.locator("#modalCancelBtn").click();
  expect(await page.evaluate(() => JSON.stringify(window.__PT_TOURNAMENT__.finalPhase.seeding))).toBe(seedingBefore);
  await expect(warning).toBeVisible();
  // Confirmer : tableau refait, scores de tableau effacés.
  await warning.locator("button").click();
  await confirmModal(page);
  await expect(page.locator('#bracketStaleWarnings [data-stale-phase="finalPhase"]')).toHaveCount(0);
  expect(await page.evaluate(() => phaseHasBracketScores(window.__PT_TOURNAMENT__.finalPhase))).toBe(false);
  expectNoProblems(problems);
});

test("rechargement et lien de partage : le tournoi et ses scores sont retrouvés", async ({ page, browser }) => {
  await addTeams(page, TEAMS.slice(0, 6));
  await page.locator("#generatePools").click();
  await fillScores(page, "#poolsContainer");
  const scores = await page.locator("#poolsContainer .score-input").evaluateAll(els => els.map(e => e.value));

  await page.reload();
  await goTo(page, "jouer");
  expect(await page.locator("#poolsContainer .score-input").evaluateAll(els => els.map(e => e.value))).toEqual(scores);

  const url = await page.evaluate(() => buildTournamentShareableUrl());
  const other = await browser.newContext();
  const page2 = await other.newPage();
  const problems2 = watchPage(page2);
  await page2.goto(url);
  await goTo(page2, "jouer");
  expect(await page2.locator("#poolsContainer .score-input").evaluateAll(els => els.map(e => e.value))).toEqual(scores);
  expectNoProblems(problems2);
  await other.close();
  expectNoProblems(problems);
});

test("lien piégé : aucun script exécuté, tournoi chargé avec le score piégé vide", async ({ page }) => {
  // On part d'un vrai tournoi généré par l'app, puis on piège un score.
  await addTeams(page, TEAMS.slice(0, 4));
  await page.locator("#generatePools").click();
  const state = await page.evaluate(() => getTournamentState());
  const firstKey = Object.keys(state.tournament.pools[0].scores)[0] || "0-0";
  state.tournament.pools[0].scores[firstKey] = { a: '"><img src=x onerror=alert(1)>', b: 7 };

  await page.goto(`tournoi.html?d=${shareParam(state)}`);
  await goTo(page, "jouer");
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await expect(page.locator("#poolsContainer .score-input").first()).toHaveValue("");
  expectNoProblems(problems);
});
