"use strict";
// Saisie rapide du score (js/shared/quick-score.js), commune aux deux pages :
// toucher le nom de l'équipe gagnante (11 points), puis le score du perdant
// (0 à 9) ou « Prolongation » (12–10, 13–11...). Les boutons −/+ et le
// clavier restent disponibles.
const { test, expect } = require("@playwright/test");
const { watchPage, expectNoProblems, addPlayers, generate } = require("./helpers");

let problems;
test.beforeEach(({ page }) => { problems = watchPage(page); });

const firstCard = (page) => page.locator("#schedule .round:not([hidden]) .match-card").first();

test("Rotation : nom du gagnant puis score du perdant, en deux gestes", async ({ page }) => {
  await page.goto("index.html");
  await addPlayers(page, ["Alice", "Bruno", "Chloé", "David"]);
  await generate(page);
  const card = firstCard(page);
  const inputs = card.locator(".score-input");
  const [pick1, pick2] = [card.locator(".team-pick").nth(0), card.locator(".team-pick").nth(1)];

  await expect(pick1).toHaveAttribute("aria-expanded", "false");
  await pick1.click();
  await expect(pick1).toHaveAttribute("aria-expanded", "true");
  const panel = card.locator(".quick-score");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute("role", "group");
  await expect(panel.locator(".quick-chip")).toHaveCount(11); // 0 à 9 + Prolongation
  // Tout le panneau est visible, au-dessus de la barre d'action collante.
  await expect.poll(() => page.evaluate(() => {
    const chip = document.querySelector(".quick-chip.is-overtime").getBoundingClientRect();
    const bar = document.querySelector('[data-screen="jouer"] .cta-bar').getBoundingClientRect();
    return chip.bottom <= bar.top + 1;
  })).toBe(true);
  // Rien n'est enregistré tant que le score du perdant n'est pas choisi.
  await expect(inputs.nth(0)).toHaveValue("");

  await panel.getByRole("button", { name: "11 à 7" }).click();
  await expect(inputs.nth(0)).toHaveValue("11");
  await expect(inputs.nth(1)).toHaveValue("7");
  await expect(panel).toBeHidden();
  await expect(card).toHaveClass(/is-done/);
  await expect(card.locator(".court-state")).toHaveText("Terminé 11–7");

  // Correction : l'autre équipe gagne, en prolongation (12–10 puis 13–11).
  await pick2.click();
  await card.locator(".quick-chip.is-overtime").click();
  await expect(inputs.nth(1)).toHaveValue("12");
  await expect(inputs.nth(0)).toHaveValue("10");
  await expect(card.locator(".quick-chip.is-overtime")).toHaveAccessibleName("Prolongation, 13 à 11");
  await card.locator(".quick-chip.is-overtime").click();
  await expect(inputs.nth(1)).toHaveValue("13");
  await expect(inputs.nth(0)).toHaveValue("11");
  await page.keyboard.press("Escape");
  await expect(card.locator(".quick-score")).toBeHidden();

  // Les boutons −/+ marchent toujours, et tout est enregistré.
  await card.locator(".team-row").nth(1).locator('.score-step[data-delta="1"]').click();
  await expect(inputs.nth(1)).toHaveValue("14");
  // Au rechargement, l'app affiche le tour suivant (celui-ci est complet).
  await page.reload();
  const saved = page.locator('#schedule .round[data-round="0"] .match-card').first().locator(".score-input");
  await expect(saved.nth(1)).toHaveValue("14");
  await expect(saved.nth(0)).toHaveValue("11");
  expectNoProblems(problems);
});

test("Rotation : utilisable au clavier, cibles tactiles d'au moins 44 px", async ({ page }) => {
  await page.goto("index.html");
  await addPlayers(page, ["Alice", "Bruno", "Chloé", "David"]);
  await generate(page);
  const card = firstCard(page);
  const pick = card.locator(".team-pick").first();

  await pick.focus();
  await page.keyboard.press("Enter");
  // Le focus passe sur la première puce ; Échap ferme sans rien enregistrer.
  await expect(card.locator(".quick-chip").first()).toBeFocused();
  for (const box of await card.locator(".quick-chip, .team-pick").evaluateAll(els => els.map(e => e.getBoundingClientRect()))) {
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  await page.keyboard.press("Escape");
  await expect(card.locator(".quick-score")).toBeHidden();
  await expect(pick).toBeFocused();
  await expect(card.locator(".score-input").first()).toHaveValue("");

  // Entrée, trois tabulations, Entrée : 11 à 3.
  await page.keyboard.press("Enter");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await expect(card.locator(".quick-chip").nth(3)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card.locator(".score-input").nth(0)).toHaveValue("11");
  await expect(card.locator(".score-input").nth(1)).toHaveValue("3");
  await expect(pick).toBeFocused();

  // La saisie directe au clavier reste possible.
  await card.locator(".score-input").nth(1).fill("9");
  await expect(card.locator(".court-state")).toHaveText("Terminé 11–9");
  expectNoProblems(problems);
});

test("Tournoi : même saisie rapide sur les matchs de poule, pas sur un match déjà joué", async ({ page }) => {
  await page.goto("tournoi.html");
  await page.locator("#addTeamInput").fill("A & B; C & D; E & F; G & H");
  await page.locator("#addTeamInput").press("Enter");
  await page.locator("#generatePools").click();
  const card = page.locator("#poolsContainer .match-card").first();
  await card.locator(".team-pick").nth(1).click();
  await card.getByRole("button", { name: "11 à 5" }).click();
  await expect(card.locator(".score-input").nth(1)).toHaveValue("11");
  await expect(card.locator(".score-input").nth(0)).toHaveValue("5");
  await expect(card.locator(".court-state")).toHaveText("Terminé 11–5");
  // Enregistré dans le tournoi (rechargement).
  await page.reload();
  await expect(page.locator("#poolsContainer .match-card").first().locator(".score-input").nth(1)).toHaveValue("11");
  // Un match en lecture seule n'a pas de nom cliquable.
  const readonlyPicks = await page.locator(".match-card[data-readonly] .team-pick").count();
  expect(readonlyPicks).toBe(0);
  expectNoProblems(problems);
});
