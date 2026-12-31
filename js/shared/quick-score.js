"use strict";

// =============================================================================
// SAISIE RAPIDE DU SCORE (Rotation et Tournoi)
// =============================================================================
// Au bord du terrain, un score se saisit en deux gestes : toucher le nom de
// l'équipe gagnante (bouton .team-pick des cartes de match, voir
// buildMatchCard dans js/app/templates.js et buildTournamentMatchCard dans
// js/tournament/render.js), puis le score de l'équipe perdante :
//   - une puce de 0 à 9 : le gagnant a 11 points ;
//   - « Prolongation » : 12–10, puis 13–11, etc. à chaque nouvel appui
//     (le panneau reste ouvert pour monter d'un cran).
// Rien n'est écrit avant le choix du score du perdant. Les deux champs sont
// alors remplis puis "input" est redéclenché, exactement comme une saisie au
// clavier ou les boutons −/+ (ui-controls.js) : enregistrement, gagnant,
// classement... passent par les listeners existants, inchangés.
// Clavier : Entrée ou Espace sur le nom ouvre le panneau (focus sur la
// première puce), Tab passe d'une puce à l'autre, Échap ferme sans rien
// enregistrer et rend le focus au nom.

const QUICK_SCORE_TARGET = 11;
let quickScoreSeq = 0;

/** Score du gagnant pour un score du perdant : 11 jusqu'à 9, puis 2 points d'écart. */
function quickWinnerScore(loser) {
  return loser <= QUICK_SCORE_TARGET - 2 ? QUICK_SCORE_TARGET : loser + 2;
}

/** Libellés de la puce « Prolongation » pour un score du perdant (10, 11...). */
function setOvertimeChip(chip, loser) {
  const winner = quickWinnerScore(loser);
  chip.dataset.loser = String(loser);
  chip.textContent = `Prolongation ${winner}–${loser}`;
  chip.setAttribute("aria-label", `Prolongation, ${winner} à ${loser}`);
}

/** Ferme le panneau ouvert dans `card` (s'il y en a un). */
function closeQuickScore(card, { focusPick = false } = {}) {
  const panel = card?.querySelector(".quick-score");
  if (!panel) return;
  const pick = card.querySelector(`.team-pick[aria-controls="${panel.id}"]`);
  panel.remove();
  card.querySelectorAll(".team-row.is-picking").forEach(row => row.classList.remove("is-picking"));
  card.querySelectorAll(".team-pick").forEach(btn => {
    btn.setAttribute("aria-expanded", "false");
    btn.removeAttribute("aria-controls");
  });
  if (focusPick && pick) pick.focus();
}

function openQuickScore(pick) {
  const card = pick.closest(".match-card");
  const winRow = pick.closest(".team-row");
  const loseRow = Array.from(card?.querySelectorAll(".team-row") || []).find(row => row !== winRow);
  const loserLabel = loseRow?.querySelector(".team-pick")?.dataset.teamLabel || "l'autre équipe";
  if (!card || !winRow || !loseRow) return;
  document.querySelectorAll(".quick-score").forEach(panel => closeQuickScore(panel.closest(".match-card")));

  const panel = document.createElement("div");
  panel.className = "quick-score";
  panel.id = `quick-score-${++quickScoreSeq}`;
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", `Points de ${loserLabel}`);

  const title = document.createElement("p");
  title.className = "quick-score-title";
  title.textContent = `Victoire de ${pick.dataset.teamLabel}, ${QUICK_SCORE_TARGET} à… : points de ${loserLabel}`;
  const chips = document.createElement("div");
  chips.className = "quick-chips";
  for (let loser = 0; loser <= QUICK_SCORE_TARGET - 2; loser++) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "quick-chip";
    chip.dataset.loser = String(loser);
    chip.textContent = String(loser);
    chip.setAttribute("aria-label", `${QUICK_SCORE_TARGET} à ${loser}`);
    chips.append(chip);
  }
  const overtime = document.createElement("button");
  overtime.type = "button";
  overtime.className = "quick-chip is-overtime";
  setOvertimeChip(overtime, QUICK_SCORE_TARGET - 1);
  chips.append(overtime);
  panel.append(title, chips);

  card.insertBefore(panel, card.querySelector(".tie-warning"));
  winRow.classList.add("is-picking");
  pick.setAttribute("aria-expanded", "true");
  pick.setAttribute("aria-controls", panel.id);
  // Panneau entièrement visible, au-dessus de la barre d'action collante
  // (marge réservée par scroll-margin-bottom, css/app.css).
  panel.scrollIntoView({ block: "nearest" });
  chips.firstElementChild.focus({ preventScroll: true });
}

/** Écrit le score choisi dans les deux champs, comme une saisie au clavier. */
function applyQuickScore(chip) {
  const card = chip.closest(".match-card");
  const panel = chip.closest(".quick-score");
  const pick = card?.querySelector(`.team-pick[aria-controls="${panel?.id}"]`);
  const winRow = pick?.closest(".team-row");
  const loseRow = Array.from(card?.querySelectorAll(".team-row") || []).find(row => row !== winRow);
  const winInput = winRow?.querySelector(".score-input");
  const loseInput = loseRow?.querySelector(".score-input");
  if (!winInput || !loseInput || winInput.readOnly || loseInput.readOnly) return;

  const loser = parseInt(chip.dataset.loser, 10);
  winInput.value = String(quickWinnerScore(loser));
  loseInput.value = String(loser);
  winInput.dispatchEvent(new Event("input", { bubbles: true }));
  loseInput.dispatchEvent(new Event("input", { bubbles: true }));

  // La carte a pu être redessinée (tableau du Tournoi qui avance) : le
  // panneau a alors disparu avec elle.
  if (!chip.isConnected) return;
  if (chip.classList.contains("is-overtime")) {
    setOvertimeChip(chip, loser + 1);
    chip.focus();
  } else {
    closeQuickScore(card, { focusPick: true });
  }
}

document.addEventListener("click", (e) => {
  const chip = e.target.closest(".quick-chip");
  if (chip) { applyQuickScore(chip); return; }
  const pick = e.target.closest(".team-pick");
  if (!pick) return;
  if (pick.getAttribute("aria-expanded") === "true") closeQuickScore(pick.closest(".match-card"), { focusPick: true });
  else openQuickScore(pick);
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const card = e.target.closest?.(".match-card");
  if (!card?.querySelector(".quick-score")) return;
  e.preventDefault();
  closeQuickScore(card, { focusPick: true });
});
