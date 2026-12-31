"use strict";

// =============================================================================
// MODE TOURNOI — EVENEMENTS
// =============================================================================

function clearTeamsMessages() {
  if (elTeamsWarning) { elTeamsWarning.hidden = true; elTeamsWarning.textContent = ""; }
  if (elTeamsError) { elTeamsError.hidden = true; elTeamsError.textContent = ""; }
}

/**
 * La phase finale a-t-elle déjà une progression (au moins un tour joué, ou
 * un score en cours de saisie) ? Sert à avertir avant de l'écraser.
 */
function finalPhaseHasAnyProgress(finalPhase) {
  if (!finalPhase) return false;
  if (finalPhase.rounds.length > 0) return true;
  return finalPhase.segments.some(s => Object.keys(s.scores).length > 0);
}

/**
 * Le tournoi actuel a-t-il déjà une progression (score de poule, de phase
 * finale ou de matchs de classement) ? Sert à avertir avant de régénérer les
 * poules et tout perdre.
 */
function tournamentHasAnyScore(tournament) {
  if (!tournament) return false;
  const poolsHaveScores = tournament.pools.some(pool =>
    Object.values(pool.scores).some(s => s && (s.a != null || s.b != null))
  );
  if (poolsHaveScores) return true;
  return finalPhaseHasAnyProgress(tournament.finalPhase) || finalPhaseHasAnyProgress(tournament.consolationPhase);
}

// --------------------------------------------------
// SAISIE DES EQUIPES
// --------------------------------------------------

elTeams.addEventListener("input", () => {
  clearTeamsMessages();
  updateTeamCountBadge();
  autoSaveTournamentState();
});

// Niveaux des équipes (voir window.__PT_TEAM_LEVELS__, entièrement optionnel) :
// même principe que la liste des équipes elle-même, régénérée à chaque frappe
// dans #teams (voir updateTeamCountBadge) — le listener reste donc délégué
// sur le conteneur plutôt que posé sur chaque <select> individuellement.
if (elTeamLevelsList) {
  elTeamLevelsList.addEventListener("change", (e) => {
    if (!e.target.classList.contains("team-level-select")) return;
    const teamId = parseInt(e.target.dataset.teamId, 10);
    const val = parseInt(e.target.value, 10);
    window.__PT_TEAM_LEVELS__[teamId] = isNaN(val) ? 3 : val;
    autoSaveTournamentState();
  });
}

// Niveaux des joueurs individuels avant formation des paires (voir
// window.__PT_PLAYER_LEVELS__, entièrement optionnel) : même principe,
// régénéré à chaque frappe dans #individualPlayers.
elIndividualPlayers.addEventListener("input", () => {
  renderIndividualPlayerLevels();
  autoSaveTournamentState();
});

if (elIndividualPlayerLevelsList) {
  elIndividualPlayerLevelsList.addEventListener("change", (e) => {
    if (!e.target.classList.contains("player-level-select")) return;
    const player = e.target.dataset.player;
    const val = parseInt(e.target.value, 10);
    window.__PT_PLAYER_LEVELS__[player] = isNaN(val) ? 3 : val;
    autoSaveTournamentState();
  });
}

// Vue liste éditable pour la liste d'équipes (voir js/shared/ui-controls.js) :
// chaque ligne est déjà une équipe complète ("Alice & Bob"), pas besoin d'un
// découpage supplémentaire par virgule (elle sert à séparer les deux joueurs
// AU SEIN d'une équipe, pas les équipes entre elles).
wireEditableListView({
  textareaId: "teams",
  listContainerId: "teamsListView",
  toggleBtnId: "teamsListToggle",
  addBtnId: "teamsListAdd",
  rowPlaceholder: "Alice & Bob",
  split: text => text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
});

btnImportGroup.addEventListener("click", async () => {
  const groupId = elImportGroupSelect.value;
  if (!groupId) return;

  let groups = [];
  try {
    groups = sanitizePlayerGroups(JSON.parse(appStorage.getItem("pb_player_groups") || "[]"));
  } catch {
    groups = [];
  }
  const group = groups.find(g => String(g.id) === String(groupId));
  if (!group || !group.players || !group.players.length) return;

  const players = group.players;
  const lines = [];
  for (let i = 0; i + 1 < players.length; i += 2) {
    lines.push(`${players[i]} & ${players[i + 1]}`);
  }
  const leftover = players.length % 2 === 1 ? players[players.length - 1] : null;

  const doImport = async () => {
    elTeams.value = lines.join("\n");
    // Niveaux enregistrés avec le groupe (mode Rotation) : chaque équipe reçoit
    // la moyenne arrondie de ses deux joueurs (3 = neutre si non renseigné).
    const levels = group.levels || {};
    if (Object.keys(levels).length) {
      const teamLevels = Object.create(null);
      lines.forEach((_, idx) => {
        const a = ownValue(levels, players[2 * idx]) ?? 3;
        const b = ownValue(levels, players[2 * idx + 1]) ?? 3;
        teamLevels[idx] = Math.round((a + b) / 2);
      });
      window.__PT_TEAM_LEVELS__ = teamLevels;
    }
    clearTeamsMessages();
    updateTeamCountBadge();
    autoSaveTournamentState();
    if (leftover) {
      await alertModal(
        `"${leftover}" n'a pas pu être associé(e) (nombre impair de joueurs dans le groupe) : ajoutez-le/la manuellement à une équipe si besoin.`,
        { title: "Import partiel", icon: "⚠️" }
      );
    }
  };

  if (elTeams.value.trim()) {
    const confirmed = await confirmModal(
      "Cela remplacera les équipes actuellement saisies. Continuer ?",
      { title: "Remplacer les équipes ?", confirmText: "Remplacer", icon: "📥" }
    );
    if (!confirmed) return;
  }
  await doImport();
});

btnFormPairs.addEventListener("click", async () => {
  const { players, duplicatePlayers } = parsePlayerList(elIndividualPlayers.value);

  if (players.length < 2) {
    await alertModal("Saisissez au moins 2 joueurs à associer.", { title: "Liste trop courte", icon: "⚠️" });
    return;
  }

  if (elTeams.value.trim()) {
    const confirmed = await confirmModal(
      "Cela remplacera les équipes actuellement saisies. Continuer ?",
      { title: "Remplacer les équipes ?", confirmText: "Remplacer", icon: "🎲" }
    );
    if (!confirmed) return;
  }

  const { pairs, leftover, pairLevels } = autoPairPlayers(players, window.__PT_PLAYER_LEVELS__);
  elTeams.value = pairs.map(([a, b]) => `${a} & ${b}`).join("\n");

  // La liste d'équipes est entièrement remplacée : les anciens niveaux par
  // équipe (indexés par position, voir parseTeams) n'ont plus de sens ici et
  // sont réinitialisés avec le niveau moyen de chaque nouvelle paire (voir
  // autoPairPlayers) plutôt que de laisser d'anciennes valeurs désormais mal
  // associées, ou de perdre l'équilibrage déjà calculé lors de la formation.
  window.__PT_TEAM_LEVELS__ = Object.create(null);
  pairLevels.forEach((level, idx) => { window.__PT_TEAM_LEVELS__[idx] = level; });

  clearTeamsMessages();
  updateTeamCountBadge();
  autoSaveTournamentState();

  if (duplicatePlayers.length) {
    await alertModal(
      `Nom(s) en double dans la liste (avant association) : ${duplicatePlayers.join(", ")}. Vérifiez qu'il ne s'agit pas d'une erreur de saisie.`,
      { title: "Doublon détecté", icon: "⚠️" }
    );
  }
  if (leftover) {
    await alertModal(
      `"${leftover}" n'a pas pu être associé(e) (nombre impair de joueurs) : ajoutez-le/la manuellement à une équipe si besoin.`,
      { title: "Association partielle", icon: "⚠️" }
    );
  }
});

// --------------------------------------------------
// GENERATION DES POULES
// --------------------------------------------------

/**
 * Réglages du formulaire au moment de générer, ramenés dans les bornes des
 * champs (voir tournoi.html) : un <input type="number"> n'impose pas son max
 * à une valeur saisie au clavier ou posée par script, et un tournoi démesuré
 * gèlerait la page. Les valeurs corrigées sont réécrites dans le formulaire.
 * @returns {{numPools: number, qualifiersPerPool: number, numCourts: number, clamped: boolean}}
 */
function readTournamentSettings() {
  const pools = clampFormInt(elNumPools.value, 1, 16, 1);
  const qualifiers = clampFormInt(elQualifiersPerPool.value, 1, 8, 1);
  const courts = clampFormInt(elNumCourts.value, 1, 16, 1);
  if (pools.clamped) elNumPools.value = pools.value;
  if (qualifiers.clamped) elQualifiersPerPool.value = qualifiers.value;
  if (courts.clamped) elNumCourts.value = courts.value;
  return {
    numPools: pools.value,
    qualifiersPerPool: qualifiers.value,
    numCourts: courts.value,
    clamped: pools.clamped || qualifiers.clamped || courts.clamped
  };
}

/** Équipes valides du formulaire, limitées à SANITIZE_LIMITS.maxTeams. */
function readTournamentTeams() {
  const parsed = parseTeams(elTeams.value);
  const tooMany = parsed.teams.length > SANITIZE_LIMITS.maxTeams;
  return { ...parsed, teams: parsed.teams.slice(0, SANITIZE_LIMITS.maxTeams), tooMany };
}

btnGeneratePools.addEventListener("click", async () => {
  clearTeamsMessages();

  const { teams, invalidLines, duplicatePlayers, tooMany } = readTournamentTeams();
  const settings = readTournamentSettings();

  const warnings = [];
  if (settings.clamped) {
    warnings.push("Réglages hors limites ramenés au maximum autorisé (16 poules, 8 qualifiés par poule, 16 terrains).");
  }
  if (tooMany) {
    warnings.push(`Seules les ${SANITIZE_LIMITS.maxTeams} premières équipes sont prises en compte.`);
  }
  if (invalidLines.length) {
    warnings.push(`${invalidLines.length} ligne(s) ignorée(s) (format attendu : "Joueur A & Joueur B") : ${invalidLines.join(" / ")}`);
  }
  if (duplicatePlayers.length) {
    warnings.push(`Joueur(s) présent(s) dans plusieurs équipes : ${duplicatePlayers.join(", ")}.`);
  }
  if (warnings.length) {
    elTeamsWarning.hidden = false;
    elTeamsWarning.textContent = warnings.join(" ");
  }

  if (teams.length < 2) {
    elTeamsError.hidden = false;
    elTeamsError.textContent = "Il faut au moins 2 équipes valides pour générer des poules.";
    return;
  }

  const { numPools, qualifiersPerPool, numCourts } = settings;
  const mode = elPoolAssignMode.value;

  if (numPools > teams.length) {
    elTeamsError.hidden = false;
    elTeamsError.textContent = `${numPools} poules demandées, mais seulement ${teams.length} équipe(s) au total.`;
    return;
  }

  if (tournamentHasAnyScore(window.__PT_TOURNAMENT__)) {
    const confirmed = await confirmModal(
      "Des scores sont déjà saisis pour ce tournoi. Régénérer les poules les effacera de l'écran ; si au moins un match est terminé, le tournoi est d'abord rangé automatiquement dans l'historique. Continuer ?",
      { title: "Régénérer les poules ?", confirmText: "Régénérer", icon: "⚠️" }
    );
    if (!confirmed) return;
  }

  if (mode === "manual") {
    const defaultPools = dealRoundRobinIntoPools(teams, numPools);
    const assignment = {};
    defaultPools.forEach((poolTeams, poolIdx) => {
      poolTeams.forEach(team => { assignment[team.id] = poolIdx; });
    });
    window.__PT_MANUAL_ASSIGNMENT__ = assignment;

    renderManualAssignList(teams, numPools, assignment);
    elManualAssignSection.hidden = false;
    elPoolsSection.hidden = true;
    elPoolStandingsSection.hidden = true;
    elManualAssignSection.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  const pools = buildPools(teams, numPools, mode, null, window.__PT_TEAM_LEVELS__);
  const courtNames = parseCourtNames(elCourtNames.value);
  const courtAllocation = allocateCourtsToPools(pools, numCourts);
  archiveCurrentTournament();
  window.__PT_TOURNAMENT__ = { tournamentId: Date.now(), teams, numPools, qualifiersPerPool, poolAssignMode: mode, numCourts, courtNames, courtAllocation, pools, forfeitedTeamIds: [], hiddenPoolIndices: [], hiddenMatchKeys: [] };

  elManualAssignSection.hidden = true;
  renderPools(pools, courtNames, courtAllocation, [], new Set());
  renderPoolStandings(pools, qualifiersPerPool, new Set());
  elPoolsSection.hidden = false;
  elPoolStandingsSection.hidden = false;
  // Une génération précédente a pu laisser des brackets et un classement
  // final à l'écran : on repart d'un affichage propre.
  renderBothBracketPhases(window.__PT_TOURNAMENT__);
  renderFinalRanking(window.__PT_TOURNAMENT__);
  renderTournamentProgress(window.__PT_TOURNAMENT__);
  autoSaveTournamentState();
  goToStage("poules");
  showToast(elTeamsWarning && !elTeamsWarning.hidden
    ? elTeamsWarning.textContent
    : `${pools.length} poule${pools.length > 1 ? "s" : ""} générée${pools.length > 1 ? "s" : ""}`, elTeamsWarning && !elTeamsWarning.hidden ? 5000 : 2400);
});

// --------------------------------------------------
// REPARTITION MANUELLE
// --------------------------------------------------

btnConfirmManualAssign.addEventListener("click", () => {
  const { teams } = readTournamentTeams();
  const { numPools, qualifiersPerPool, numCourts } = readTournamentSettings();

  const manualPoolIndexByTeamId = {};
  elManualAssignList.querySelectorAll(".manual-pool-select").forEach(select => {
    const teamId = parseInt(select.dataset.teamId, 10);
    manualPoolIndexByTeamId[teamId] = parseInt(select.value, 10) || 0;
  });

  const pools = buildPools(teams, numPools, "manual", manualPoolIndexByTeamId);
  const courtNames = parseCourtNames(elCourtNames.value);
  const courtAllocation = allocateCourtsToPools(pools, numCourts);
  archiveCurrentTournament();
  window.__PT_TOURNAMENT__ = { tournamentId: Date.now(), teams, numPools, qualifiersPerPool, poolAssignMode: "manual", numCourts, courtNames, courtAllocation, pools, forfeitedTeamIds: [], hiddenPoolIndices: [], hiddenMatchKeys: [] };

  elManualAssignSection.hidden = true;
  renderPools(pools, courtNames, courtAllocation, [], new Set());
  renderPoolStandings(pools, qualifiersPerPool, new Set());
  elPoolsSection.hidden = false;
  elPoolStandingsSection.hidden = false;
  renderBothBracketPhases(window.__PT_TOURNAMENT__);
  renderFinalRanking(window.__PT_TOURNAMENT__);
  renderTournamentProgress(window.__PT_TOURNAMENT__);
  autoSaveTournamentState();
  goToStage("poules");
  showToast("Poules générées");
});

// --------------------------------------------------
// TERRAINS (mise à jour à chaud si des poules existent déjà, sans jamais
// toucher aux matchs/scores déjà saisis — seul l'étiquetage change)
// --------------------------------------------------

function refreshCourtsOnExistingTournament() {
  autoSaveTournamentState();
  const tournament = window.__PT_TOURNAMENT__;
  if (!tournament) return;

  tournament.numCourts = clampFormInt(elNumCourts.value, 1, 16, 1).value;
  tournament.courtNames = parseCourtNames(elCourtNames.value);
  tournament.courtAllocation = allocateCourtsToPools(tournament.pools, tournament.numCourts);
  renderPools(tournament.pools, tournament.courtNames, tournament.courtAllocation, tournament.hiddenPoolIndices || [], new Set(tournament.hiddenMatchKeys || []));
  renderBothBracketPhases(tournament);
}

elCourtNames.addEventListener("input", refreshCourtsOnExistingTournament);
elNumCourts.addEventListener("input", refreshCourtsOnExistingTournament);

// --------------------------------------------------
// SAISIE DES SCORES DE POULE (délégation d'événement)
// --------------------------------------------------

elPoolsContainer.addEventListener("input", (e) => {
  if (!e.target.classList.contains("score-input")) return;

  const tournament = window.__PT_TOURNAMENT__;
  if (!tournament) return;

  const poolIdx = parseInt(e.target.dataset.pool, 10);
  const roundIdx = e.target.dataset.round;
  const matchIdx = e.target.dataset.match;
  const side = e.target.dataset.side;
  const val = parseInt(e.target.value, 10);

  const pool = tournament.pools[poolIdx];
  if (!pool) return;

  const key = `${roundIdx}-${matchIdx}`;
  if (!pool.scores[key]) pool.scores[key] = {};
  pool.scores[key][side] = Number.isNaN(val) ? null : val;
  // Un score saisi à la main écrase la résolution automatique de forfait,
  // le cas échéant (voir setTeamForfeited) : ce n'est plus un forfait, c'est
  // un vrai résultat.
  delete pool.scores[key].forfeit;

  renderPoolStandings(tournament.pools, tournament.qualifiersPerPool, new Set(tournament.forfeitedTeamIds || []));
  renderTournamentProgress(tournament);
  autoSaveTournamentState();
});

// Navigation clavier rapide (Entrée -> champ de score suivant, poules PUIS
// phase finale PUIS matchs de classement puisque .bracket-score-input porte
// aussi la classe .score-input) : voir js/shared/ui-controls.js, module
// chargé sur les deux pages.

// --------------------------------------------------
// RENOMMAGE ET FORFAIT D'UNE EQUIPE (depuis le tableau de classement de poule,
// seul endroit où chaque équipe apparaît individuellement quel que soit
// l'état d'avancement du tournoi — poules seules, phase finale en cours...)
// --------------------------------------------------

/**
 * Réaffiche tout ce qui peut dépendre du nom ou du statut forfait d'une
 * équipe (poules, classements de poule, phase finale et matchs de
 * classement, classement final) et sauvegarde.
 */
function refreshAfterTeamEdit(tournament) {
  const forfeitedTeamIds = new Set(tournament.forfeitedTeamIds || []);
  renderPools(tournament.pools, tournament.courtNames, tournament.courtAllocation, tournament.hiddenPoolIndices || [], new Set(tournament.hiddenMatchKeys || []));
  renderPoolStandings(tournament.pools, tournament.qualifiersPerPool, forfeitedTeamIds);
  renderBothBracketPhases(tournament);
  renderFinalRanking(tournament);
  renderTournamentProgress(tournament);
  autoSaveTournamentState();
}

elPoolStandingsContainer.addEventListener("click", (e) => {
  const renameBtn = e.target.closest(".team-rename-btn");
  if (!renameBtn) return;

  const tournament = window.__PT_TOURNAMENT__;
  if (!tournament) return;

  const teamId = parseInt(renameBtn.dataset.teamId, 10);
  const cell = renameBtn.closest("td");
  const nameSpan = cell.querySelector(".team-name-text");
  const previousName = nameSpan.textContent;

  cell.innerHTML = `<input type="text" class="team-rename-input" value="${escapeHtml(previousName)}" maxlength="80" />`;
  const input = cell.querySelector(".team-rename-input");
  input.focus();
  input.select();

  let settled = false;
  const commit = () => {
    if (settled) return;
    settled = true;
    const newName = input.value.trim();
    if (newName && newName !== previousName) {
      renameTeamEverywhere(tournament, teamId, newName);
      refreshAfterTeamEdit(tournament);
    } else {
      renderPoolStandings(tournament.pools, tournament.qualifiersPerPool, new Set(tournament.forfeitedTeamIds || []));
    }
  };

  input.addEventListener("blur", commit);
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") input.blur();
    else if (ev.key === "Escape") { settled = true; renderPoolStandings(tournament.pools, tournament.qualifiersPerPool, new Set(tournament.forfeitedTeamIds || [])); }
  });
});

elPoolStandingsContainer.addEventListener("click", async (e) => {
  const forfeitBtn = e.target.closest(".team-forfeit-btn");
  if (!forfeitBtn) return;

  const tournament = window.__PT_TOURNAMENT__;
  if (!tournament) return;

  const teamId = parseInt(forfeitBtn.dataset.teamId, 10);
  const teamName = forfeitBtn.dataset.teamName || "cette équipe";
  const alreadyForfeited = (tournament.forfeitedTeamIds || []).includes(teamId);

  if (!alreadyForfeited) {
    const confirmed = await confirmModal(
      `Les matchs restants de "${teamName}" (poules et/ou phase finale) seront automatiquement comptés perdus. Continuer ?`,
      { title: "Déclarer forfait ?", confirmText: "Déclarer forfait", icon: "🚫" }
    );
    if (!confirmed) return;
  }

  setTeamForfeited(tournament, teamId, !alreadyForfeited);

  const forfeitedTeamIds = new Set(tournament.forfeitedTeamIds || []);
  if (tournament.finalPhase) progressFinalPhase(tournament.finalPhase, forfeitedTeamIds);
  if (tournament.consolationPhase) progressFinalPhase(tournament.consolationPhase, forfeitedTeamIds);

  refreshAfterTeamEdit(tournament);
});

// --------------------------------------------------
// MASQUAGE MANUEL (poules et matchs) — purement visuel, ne touche à aucun
// score ni à aucune donnée : voir renderPools/wrapHideableMatch (render.js).
// On bascule juste la classe CSS + le libellé du bouton concerné plutôt que
// de tout réafficher, pour ne jamais perdre le focus/la saisie en cours dans
// un autre match.
// --------------------------------------------------

elPoolsContainer.addEventListener("click", (e) => {
  const btn = e.target.closest(".pool-hide-btn");
  if (!btn) return;

  const tournament = window.__PT_TOURNAMENT__;
  if (!tournament) return;

  const poolIdx = parseInt(btn.dataset.poolIndex, 10);
  if (!Array.isArray(tournament.hiddenPoolIndices)) tournament.hiddenPoolIndices = [];

  const pos = tournament.hiddenPoolIndices.indexOf(poolIdx);
  const nowHidden = pos === -1;
  if (nowHidden) tournament.hiddenPoolIndices.push(poolIdx);
  else tournament.hiddenPoolIndices.splice(pos, 1);

  const poolCard = btn.closest(".pool-card");
  if (poolCard) poolCard.classList.toggle("pool-collapsed", nowHidden);
  btn.innerHTML = `${nowHidden ? ICON_EYE_SVG : ICON_EYE_OFF_SVG}<span>${nowHidden ? "Afficher" : "Masquer"}</span>`;
  btn.title = nowHidden ? "Afficher cette poule" : "Masquer cette poule";

  autoSaveTournamentState();
});

/**
 * Replie ou déplie TOUTES les poules d'un coup (voir #collapseAllPoolsBtn /
 * #expandAllPoolsBtn) : utile avec beaucoup de poules, pour ne pas avoir à
 * cliquer poule par poule. Ne touche jamais au masquage des matchs
 * individuels (indépendant, voir wireMatchHideButtons ci-dessous).
 */
function setAllPoolsHidden(hidden) {
  const tournament = window.__PT_TOURNAMENT__;
  if (!tournament) return;

  tournament.hiddenPoolIndices = hidden ? tournament.pools.map((_, idx) => idx) : [];
  renderPools(
    tournament.pools,
    tournament.courtNames,
    tournament.courtAllocation,
    tournament.hiddenPoolIndices,
    new Set(tournament.hiddenMatchKeys || [])
  );
  autoSaveTournamentState();
}

if (btnCollapseAllPools) btnCollapseAllPools.addEventListener("click", () => setAllPoolsHidden(true));
if (btnExpandAllPools) btnExpandAllPools.addEventListener("click", () => setAllPoolsHidden(false));

/**
 * Câble le masquage/affichage manuel d'un match (bouton `.match-hide-btn`,
 * voir wrapHideableMatch dans render.js) sur un conteneur de matchs (poules
 * ou l'un des deux brackets — même logique partout).
 */
function wireMatchHideButtons(container) {
  container.addEventListener("click", (e) => {
    const btn = e.target.closest(".match-hide-btn");
    if (!btn) return;

    const tournament = window.__PT_TOURNAMENT__;
    if (!tournament) return;

    const key = btn.dataset.hideKey;
    if (!Array.isArray(tournament.hiddenMatchKeys)) tournament.hiddenMatchKeys = [];

    const pos = tournament.hiddenMatchKeys.indexOf(key);
    const nowHidden = pos === -1;
    if (nowHidden) tournament.hiddenMatchKeys.push(key);
    else tournament.hiddenMatchKeys.splice(pos, 1);

    const wrapper = btn.closest(".match-wrapper");
    if (wrapper) wrapper.classList.toggle("match-hidden", nowHidden);
    btn.innerHTML = nowHidden ? ICON_EYE_SVG : ICON_EYE_OFF_SVG;
    btn.title = nowHidden ? "Afficher ce match" : "Masquer ce match";

    autoSaveTournamentState();
  });
}

wireMatchHideButtons(elPoolsContainer);
wireMatchHideButtons(elFinalPhaseContainer);
wireMatchHideButtons(elConsolationPhaseContainer);

// --------------------------------------------------
// PHASE FINALE
// --------------------------------------------------

/**
 * Câble le bouton "Générer..." d'un bracket à classement complet (phase
 * finale ou matchs de classement des non-qualifiés — même moteur pour les
 * deux, voir engine.js) : mêmes vérifications, seules la source des équipes
 * et le décalage de classement changent.
 */
/**
 * Tire (ou retire) une phase finale ou une consolante : tableau construit
 * avec les équipes données, tirage et forfaits du moment enregistrés (voir
 * bracketPhaseStatus), puis repos et forfaits résolus.
 */
function drawBracketPhase(tournament, phaseKey, seeded, rankOffset) {
  const forfeits = tournament.forfeitedTeamIds || [];
  tournament[phaseKey] = buildFinalPhase(seeded, rankOffset, forfeits);
  progressFinalPhase(tournament[phaseKey], new Set(forfeits));
}

// Équipes et décalage de places de chaque phase (communs à « Générer » et à
// « Mettre à jour » après une correction de poule).
const BRACKET_PHASES = {
  finalPhase: {
    stage: "finale",
    // Une équipe forfait AVANT ce tirage (donc encore en phase de poules)
    // libère sa place : la suivante de sa poule est qualifiée à sa place,
    // plutôt que de lui laisser une place vide en phase finale qu'elle
    // perdrait automatiquement à chaque tour (voir seedTeamsByPoolRange).
    getSeededTeams: t => seedQualifiedTeams(t.pools, t.qualifiersPerPool, new Set(t.forfeitedTeamIds || [])),
    getRankOffset: () => 0
  },
  consolationPhase: {
    stage: "classement",
    getSeededTeams: t => seedNonQualifiedTeams(t.pools, t.qualifiersPerPool, new Set(t.forfeitedTeamIds || [])),
    getRankOffset: t => seedQualifiedTeams(t.pools, t.qualifiersPerPool, new Set(t.forfeitedTeamIds || [])).length
  }
};

// « Mettre à jour la phase finale / la consolante » (avertissement de
// renderBracketStaleWarnings) : jamais de reconstruction sans accord quand
// des scores de tableau existent.
document.getElementById("bracketStaleWarnings")?.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-update-phase]");
  if (!btn) return;
  const tournament = window.__PT_TOURNAMENT__;
  const phaseKey = btn.dataset.updatePhase;
  const config = BRACKET_PHASES[phaseKey];
  if (!tournament || !config || !tournament[phaseKey]) return;

  const label = BRACKET_PHASE_LABELS[phaseKey];
  const { hasScores } = bracketPhaseStatus(tournament, phaseKey);
  if (hasScores) {
    const confirmed = await confirmModal(
      `Le tableau de ${label.name} va être refait avec les classements de poule actuels.\n\nTous les scores déjà saisis dans ce tableau seront effacés, ainsi que son classement. Les scores de poule ne changent pas.`,
      { title: "Refaire le tableau ?", confirmText: label.update, icon: "⚠️" }
    );
    if (!confirmed) return;
  }
  drawBracketPhase(tournament, phaseKey, config.getSeededTeams(tournament), config.getRankOffset(tournament));
  renderBothBracketPhases(tournament);
  renderFinalRanking(tournament);
  renderTournamentProgress(tournament);
  autoSaveTournamentState();
  goToStage(config.stage);
  showToast(phaseKey === "finalPhase" ? "Phase finale mise à jour" : "Consolante mise à jour");
});

function wireBracketGenerateButton(button, { phaseKey, stage, doneMessage, getSeededTeams, getRankOffset, notEnoughMessage }) {
  button.addEventListener("click", async () => {
    const tournament = window.__PT_TOURNAMENT__;
    if (!tournament) {
      await alertModal("Générez d'abord les poules.", { title: "Poules manquantes", icon: "⚠️" });
      return;
    }

    if (!tournament.pools.every(isPoolComplete)) {
      await alertModal(
        "Tous les matchs de poule doivent être terminés (scores saisis) avant de continuer.",
        { title: "Poules non terminées", icon: "⚠️" }
      );
      return;
    }

    const seeded = getSeededTeams(tournament);
    if (seeded.length < 2) {
      await alertModal(notEnoughMessage, { title: "Pas assez d'équipes", icon: "⚠️" });
      return;
    }

    if (finalPhaseHasAnyProgress(tournament[phaseKey])) {
      const confirmed = await confirmModal(
        "Une progression existe déjà ici. La régénérer l'effacera. Continuer ?",
        { title: "Régénérer ?", confirmText: "Régénérer", icon: "⚠️" }
      );
      if (!confirmed) return;
    }

    drawBracketPhase(tournament, phaseKey, seeded, getRankOffset(tournament));

    renderBothBracketPhases(tournament);
    renderFinalRanking(tournament);
    renderTournamentProgress(tournament);
    autoSaveTournamentState();
    goToStage(stage);
    showToast(doneMessage);
  });
}

/**
 * Délégation d'événement pour la saisie des scores d'un bracket. On ne
 * réaffiche PAS le conteneur à chaque frappe (ça ferait perdre le focus du
 * champ en cours de saisie) : uniquement quand un segment vient réellement
 * de se terminer et de produire de nouveaux segments enfants.
 */
function wireBracketScoreInputs(container, phaseKey) {
  container.addEventListener("input", (e) => {
    if (!e.target.classList.contains("bracket-score-input") || e.target.readOnly) return;

    const tournament = window.__PT_TOURNAMENT__;
    const phase = tournament?.[phaseKey];
    if (!phase) return;

    const segmentId = e.target.dataset.segment;
    const matchIdx = e.target.dataset.match;
    const side = e.target.dataset.side;
    const val = parseInt(e.target.value, 10);

    const segment = phase.segments.find(s => s.id === segmentId);
    if (!segment) return;

    if (!segment.scores[matchIdx]) segment.scores[matchIdx] = {};
    segment.scores[matchIdx][side] = Number.isNaN(val) ? null : val;

    const roundsBefore = phase.rounds.length;
    progressFinalPhase(phase, new Set(tournament.forfeitedTeamIds || []));

    if (phase.rounds.length !== roundsBefore) {
      renderBothBracketPhases(tournament);
    }
    renderFinalRanking(tournament);
    renderTournamentProgress(tournament);
    autoSaveTournamentState();
  });
}

wireBracketGenerateButton(btnGenerateFinalPhase, {
  phaseKey: "finalPhase",
  stage: "finale",
  doneMessage: "Phase finale générée",
  getSeededTeams: BRACKET_PHASES.finalPhase.getSeededTeams,
  getRankOffset: BRACKET_PHASES.finalPhase.getRankOffset,
  notEnoughMessage: "Il faut au moins 2 équipes qualifiées pour lancer une phase finale."
});

wireBracketGenerateButton(btnGenerateConsolationPhase, {
  phaseKey: "consolationPhase",
  stage: "classement",
  doneMessage: "Consolante générée",
  getSeededTeams: BRACKET_PHASES.consolationPhase.getSeededTeams,
  getRankOffset: BRACKET_PHASES.consolationPhase.getRankOffset,
  notEnoughMessage: "Il faut au moins 2 équipes non qualifiées pour générer une consolante."
});

wireBracketScoreInputs(elFinalPhaseContainer, "finalPhase");
wireBracketScoreInputs(elConsolationPhaseContainer, "consolationPhase");

// --------------------------------------------------
// VUE ARBRE DU BRACKET (bascule avec la vue liste par défaut, voir
// renderBothBracketPhases dans render.js) — une seule préférence pour la
// phase finale ET les matchs de classement.
// --------------------------------------------------

if (btnToggleBracketView) {
  btnToggleBracketView.addEventListener("click", () => {
    const tournament = window.__PT_TOURNAMENT__;
    if (!tournament) return;

    const nowTree = tournament.bracketViewMode !== "tree";
    tournament.bracketViewMode = nowTree ? "tree" : "list";
    btnToggleBracketView.textContent = nowTree ? "Vue liste" : "Vue arbre";

    renderBothBracketPhases(tournament);
    autoSaveTournamentState();
  });
}

// --------------------------------------------------
// EXPORT DU CLASSEMENT FINAL EN IMAGE (PNG)
// --------------------------------------------------

if (btnExportFinalRankingPng) {
  btnExportFinalRankingPng.addEventListener("click", async () => {
    if (!elFinalRankingContainer.innerHTML.trim()) return;

    // innerHTML (pas textContent) pour restaurer l'icône SVG du bouton une
    // fois l'export terminé, sinon elle disparaîtrait.
    const originalBtnHtml = btnExportFinalRankingPng.innerHTML;
    btnExportFinalRankingPng.textContent = "Génération…";
    btnExportFinalRankingPng.disabled = true;

    // Fond de capture = fond de l'identité visuelle et du thème en cours.
    const pageBg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#0b131d";

    try {
      const html2canvas = await loadHtml2Canvas();
      const canvas = await html2canvas(elFinalRankingContainer, {
        backgroundColor: pageBg,
        scale: 2
      });

      const imageUri = canvas.toDataURL("image/png");
      const dateLabel = new Date().toISOString().slice(0, 10);
      await imagePreviewModal(imageUri, {
        title: "Classement final — image générée",
        downloadFilename: `Classement-Tournoi-${dateLabel}.png`,
        shareText: "🏆 Classement final du tournoi"
      });
    } catch (err) {
      console.error(err);
      await alertModal(
        "Une erreur est survenue lors de la génération de l'image. Réessayez, ou changez de navigateur si le problème persiste.",
        { title: "Export impossible", icon: "⚠️" }
      );
    } finally {
      btnExportFinalRankingPng.innerHTML = originalBtnHtml;
      btnExportFinalRankingPng.disabled = false;
    }
  });
}

// --------------------------------------------------
// BOUTON FLOTTANT "REVENIR A L'ETAPE EN COURS" (voir renderTournamentProgress
// dans render.js, qui calcule la cible et gère l'affichage/masquage du
// bouton selon sa visibilité — ici, seulement le clic pour y défiler).
// --------------------------------------------------

if (btnScrollToActive) {
  btnScrollToActive.addEventListener("click", () => {
    activeScrollTarget?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}

// --------------------------------------------------
// LIEN DE PARTAGE (même principe que le mode Rotation, voir
// js/app/history-and-events.js : compresse tout l'état dans l'URL via
// lz-string — décodé au chargement de la page, voir init.js).
// --------------------------------------------------

function buildTournamentShareableUrl() {
  const state = getTournamentState();
  const jsonString = JSON.stringify(state);
  const compressedData = LZString.compressToEncodedURIComponent(jsonString);
  const urlBase = window.location.origin + window.location.pathname;
  return `${urlBase}?d=${compressedData}`;
}

if (btnCopyTournamentLink) {
  btnCopyTournamentLink.addEventListener("click", async () => {
    let urlToShare;
    try {
      urlToShare = buildTournamentShareableUrl();
    } catch (err) {
      console.error(err);
      await alertModal(
        "Impossible de construire le lien de partage (une dépendance requise n'a peut-être pas pu se charger).",
        { title: "Partage impossible", icon: "⚠️" }
      );
      return;
    }

    if (await copyTextRobust(urlToShare)) {
      showToast("Lien copié");
    } else {
      await copyFallbackModal(urlToShare, { title: "Copier le lien de partage", icon: "🔗" });
    }
  });
}

// --------------------------------------------------
// HISTORIQUE DES TOURNOIS (voir state.js pour le stockage/le rendu)
// --------------------------------------------------

if (elTournamentHistoryList) {
  elTournamentHistoryList.addEventListener("click", (e) => {
    const id = parseInt(e.target.dataset.id, 10);
    if (!id) return;

    let history = getTournamentHistory();

    if (e.target.classList.contains("load-tournament-hist-btn")) {
      // Le tournoi affiché est d'abord rangé (son entrée peut être celle
      // qu'on charge : on relit alors l'historique).
      if (archiveCurrentTournament()) history = getTournamentHistory();
      const item = history.find(x => x.id === id);
      if (item) {
        applyTournamentState(item.state);
        autoSaveTournamentState();
        if (window.__PT_TOURNAMENT__) {
          goToStage(autoStage(window.__PT_TOURNAMENT__));
          showToast("Tournoi chargé");
        } else {
          showScreen("preparer");
        }
      }
    } else if (e.target.classList.contains("del-tournament-hist-btn")) {
      const index = history.findIndex(x => x.id === id);
      if (index === -1) return;
      const [removed] = history.splice(index, 1);
      appStorage.setItem(TOURNAMENT_HISTORY_KEY, JSON.stringify(history));
      renderTournamentHistory(history);
      offerUndo("Tournoi supprimé de l'historique", () => {
        const current = getTournamentHistory();
        current.splice(Math.min(index, current.length), 0, removed);
        appStorage.setItem(TOURNAMENT_HISTORY_KEY, JSON.stringify(current));
        renderTournamentHistory(current);
      });
    }
  });
}

if (btnSaveTournamentToHistory) {
  btnSaveTournamentToHistory.addEventListener("click", async () => {
    const saved = saveTournamentToHistory();
    if (!saved) {
      await alertModal(
        "Générez d'abord des poules avant d'enregistrer ce tournoi dans l'historique.",
        { title: "Rien à enregistrer", icon: "⚠️" }
      );
      return;
    }
    showToast("Tournoi enregistré dans l'historique");
  });
}

if (btnClearTournamentHistory) {
  btnClearTournamentHistory.addEventListener("click", async () => {
    const confirmed = await confirmModal(
      "Voulez-vous vraiment vider l'historique des tournois enregistrés ? Cette action est irréversible.",
      { title: "Vider l'historique ?", confirmText: "Vider l'historique", icon: "🗑️" }
    );
    if (confirmed) {
      appStorage.removeItem(TOURNAMENT_HISTORY_KEY);
      renderTournamentHistory();
    }
  });
}

// Réinitialisation complète du mode Tournoi (menu ⋮) : efface le tournoi en
// cours, son autosave et l'historique des tournois. Les groupes de joueurs
// réguliers (partagés avec le mode Rotation) sont conservés. On recharge la
// page plutôt que de remettre chaque champ à la main : c'est le moyen le plus
// sûr de repartir des valeurs par défaut du formulaire. Le drapeau
// __PT_RESETTING__ empêche l'autosave du beforeunload (voir init.js) de
// réécrire l'état qu'on vient d'effacer.
const btnResetTournament = document.getElementById("resetTournamentBtn");
if (btnResetTournament) {
  btnResetTournament.addEventListener("click", async () => {
    const confirmed = await confirmModal(
      "Cela effacera le tournoi en cours, la sauvegarde automatique ET l'historique des tournois enregistrés.\n\nLes groupes de joueurs réguliers enregistrés seront conservés. Cette action est irréversible.",
      { title: "Réinitialiser le mode Tournoi ?", confirmText: "Tout réinitialiser", icon: "🔄" }
    );
    if (!confirmed) return;

    window.__PT_RESETTING__ = true;
    appStorage.removeItem(TOURNAMENT_STORAGE_KEY);
    appStorage.removeItem(TOURNAMENT_HISTORY_KEY);
    window.location.replace(window.location.pathname);
  });
}
