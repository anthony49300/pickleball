"use strict";

// =============================================================================
// MODE TOURNOI — SAUVEGARDE ET CHARGEMENT (localStorage)
// =============================================================================
// Clés dédiées, distinctes de celles du mode Rotation (pb_autosave, pb_history...)
// pour que les deux modes ne se marchent jamais dessus.
const TOURNAMENT_STORAGE_KEY = "pb_tournament_autosave";
const TOURNAMENT_HISTORY_KEY = "pb_tournament_history";

// Icône du badge de sauvegarde en cas d'échec (voir autoSaveTournamentState) :
// SVG inline, currentColor suit la couleur d'erreur du badge.
const ICON_ALERT_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
let tournamentSaveBadgePulseTimer = null;

/**
 * Capture l'intégralité de l'état courant du tournoi (formulaire + poules
 * générées, si elles existent).
 */
function getTournamentState() {
  return {
    teamsText: elTeams.value,
    individualPlayersText: elIndividualPlayers.value,
    numPools: elNumPools.value,
    qualifiersPerPool: elQualifiersPerPool.value,
    numCourts: elNumCourts.value,
    poolAssignMode: elPoolAssignMode.value,
    courtNamesText: elCourtNames.value,
    teamLevels: window.__PT_TEAM_LEVELS__ || {},
    playerLevels: window.__PT_PLAYER_LEVELS__ || {},
    tournament: window.__PT_TOURNAMENT__
  };
}

/**
 * Sauvegarde l'état courant dans localStorage et met à jour le badge d'en-tête :
 * bref pic d'opacité (.save-badge-pulse, voir app.css) plutôt qu'un
 * changement d'opacité en dur — un debounce (clearTimeout/setTimeout) évite
 * qu'il clignote à chaque frappe lors d'une saisie rapide. En cas d'échec
 * (localStorage indisponible), le badge reste affiché en rouge tant que le
 * problème persiste (pas d'auto-masquage, contrairement au succès).
 */
function autoSaveTournamentState() {
  try {
    appStorage.setItem(TOURNAMENT_STORAGE_KEY, JSON.stringify(getTournamentState()));
    if (elAutosaveBadge) {
      elAutosaveBadge.classList.remove("save-badge-error");
      elAutosaveBadge.innerHTML = `<i aria-hidden="true"></i><span>Enregistré</span>`;
      elAutosaveBadge.classList.add("save-badge-pulse");
      clearTimeout(tournamentSaveBadgePulseTimer);
      tournamentSaveBadgePulseTimer = setTimeout(() => {
        elAutosaveBadge.classList.remove("save-badge-pulse");
      }, 900);
    }
  } catch (e) {
    if (elAutosaveBadge) {
      clearTimeout(tournamentSaveBadgePulseTimer);
      elAutosaveBadge.classList.remove("save-badge-pulse");
      elAutosaveBadge.classList.add("save-badge-error");
      elAutosaveBadge.innerHTML = `${ICON_ALERT_SVG}<span>Sauvegarde impossible</span>`;
    }
  }
}

/**
 * Applique un état complet (formulaire + poules déjà générées, le cas
 * échéant) : utilisé aussi bien pour recharger l'autosave au démarrage que
 * pour charger un tournoi depuis l'historique (voir loadTournamentState et
 * la section HISTORIQUE DES TOURNOIS plus bas).
 * @param {Object} state - voir getTournamentState pour la forme exacte
 */
function applyTournamentState(rawState, report = {}) {
  if (!rawState) return;
  // Jamais utilisé tel quel : lien de partage, sauvegarde ou historique
  // peuvent avoir été modifiés (voir sanitizeTournamentState, sanitize.js).
  // Lève une exception si l'état est structurellement invalide.
  const state = sanitizeTournamentState(rawState, report);

  if (state.teamsText != null) elTeams.value = state.teamsText;
  if (state.individualPlayersText != null) elIndividualPlayers.value = state.individualPlayersText;
  if (state.numPools != null) elNumPools.value = state.numPools;
  if (state.qualifiersPerPool != null) elQualifiersPerPool.value = state.qualifiersPerPool;
  if (state.numCourts != null) elNumCourts.value = state.numCourts;
  if (state.poolAssignMode != null) elPoolAssignMode.value = state.poolAssignMode;
  if (state.courtNamesText != null) elCourtNames.value = state.courtNamesText;

  window.__PT_TEAM_LEVELS__ = state.teamLevels || Object.create(null);
  updateTeamCountBadge();

  window.__PT_PLAYER_LEVELS__ = state.playerLevels || Object.create(null);
  renderIndividualPlayerLevels();

  window.__PT_TOURNAMENT__ = state.tournament || null;

  if (state.tournament) {
    // Compatibilité avec un tournoi sauvegardé avant l'introduction de
    // l'allocation de terrains par poule : on la calcule si elle manque.
    if (!state.tournament.courtAllocation) {
      state.tournament.courtAllocation = allocateCourtsToPools(state.tournament.pools, state.tournament.numCourts || 1);
    }
    // Compatibilité avec un tournoi sauvegardé avant l'introduction des forfaits.
    if (!state.tournament.forfeitedTeamIds) state.tournament.forfeitedTeamIds = [];
    // Compatibilité avec un tournoi sauvegardé avant l'introduction du
    // masquage manuel des poules/matchs.
    if (!state.tournament.hiddenPoolIndices) state.tournament.hiddenPoolIndices = [];
    if (!state.tournament.hiddenMatchKeys) state.tournament.hiddenMatchKeys = [];

    renderPools(
      state.tournament.pools,
      state.tournament.courtNames || [],
      state.tournament.courtAllocation,
      state.tournament.hiddenPoolIndices,
      new Set(state.tournament.hiddenMatchKeys)
    );
    renderPoolStandings(state.tournament.pools, state.tournament.qualifiersPerPool, new Set(state.tournament.forfeitedTeamIds));
    elPoolsSection.hidden = false;
    elPoolStandingsSection.hidden = false;
  } else {
    // Etat sans tournoi généré (ex : historique sauvegardé pendant la seule
    // saisie des équipes) : on repart d'un affichage propre plutôt que de
    // garder à l'écran les poules du tournoi précédemment chargé.
    renderPools([], [], []);
    renderPoolStandings([], 1);
    elPoolsSection.hidden = true;
    elPoolStandingsSection.hidden = true;
  }

  renderBothBracketPhases(state.tournament || {});
  renderFinalRanking(state.tournament || {});
  renderTournamentProgress(state.tournament);

  // Synchronise le libellé du bouton de bascule vue liste/vue arbre avec la
  // préférence chargée (sinon il resterait sur son libellé par défaut après
  // un rechargement, en décalage avec la vue réellement affichée ci-dessus).
  if (btnToggleBracketView) {
    btnToggleBracketView.textContent = state.tournament?.bracketViewMode === "tree" ? "Vue liste" : "Vue arbre";
  }
}

/**
 * Lien de partage ramené dans les limites (voir sanitizeTournamentState) :
 * avertissement non bloquant dans #teamsWarning, l'équivalent de #warning
 * du mode Rotation.
 */
function showTournamentImportClampedWarning() {
  if (!elTeamsWarning) return;
  elTeamsWarning.textContent = "Ce lien contenait des réglages hors limites ; ils ont été ramenés aux valeurs maximales.";
  elTeamsWarning.hidden = false;
}

/**
 * Recharge l'état sauvegardé (s'il existe) au chargement de la page : formulaire
 * et, le cas échéant, poules déjà générées avec leurs scores.
 */
function loadTournamentState() {
  let state;
  try {
    state = JSON.parse(appStorage.getItem(TOURNAMENT_STORAGE_KEY) || "null");
  } catch {
    state = null;
  }
  if (!state) return;
  try {
    applyTournamentState(state);
  } catch {
    // Tournoi illisible (sauvegarde corrompue ou empoisonnée) : on garde au
    // moins le formulaire, sans le tournoi généré.
    try {
      applyTournamentState({ ...state, tournament: null });
    } catch {
      // Rien de récupérable : la page repart vide.
    }
  }
}

// =============================================================================
// HISTORIQUE DES TOURNOIS (sauvegarde manuelle, distincte de l'autosave —
// même principe que "Historique des sessions" en mode Rotation, voir
// js/app/history-and-events.js)
// =============================================================================

function getTournamentHistory() {
  try {
    // Relu depuis localStorage : nettoyé comme un lien de partage (voir sanitize.js).
    return sanitizeTournamentHistory(JSON.parse(appStorage.getItem(TOURNAMENT_HISTORY_KEY) || "[]"));
  } catch {
    return [];
  }
}

/**
 * Range un tournoi dans l'historique. Un tournoi déjà présent (même
 * tournamentId, attribué à la génération des poules) met à jour son entrée
 * et la remonte en tête, au lieu d'en créer une nouvelle (voir
 * js/shared/archive.js).
 * @param {Object} state - état Tournoi (getTournamentState ou autosave nettoyé)
 * @param {{auto?: boolean}} [opts] - auto : archivage automatique, seulement
 *   si le tournoi a au moins un score complet
 * @returns {boolean} true si le tournoi a été rangé
 */
function storeTournamentInHistory(state, { auto = false } = {}) {
  const tournament = state?.tournament;
  if (!tournament) return false;
  if (auto && !tournamentStateHasCompleteScore(state)) return false;

  // Compatibilité : un tournoi généré avant l'introduction de tournamentId
  // en reçoit un à la volée, pour que les sauvegardes suivantes le retrouvent.
  if (!tournament.tournamentId) tournament.tournamentId = Date.now();

  const entry = {
    tournamentId: tournament.tournamentId,
    date: historyDateLabel(),
    teamsCount: tournament.teams?.length || 0,
    numPools: tournament.numPools || 1,
    state
  };
  const history = upsertHistoryEntry(getTournamentHistory(), entry, item => item.tournamentId === tournament.tournamentId, Date.now());
  appStorage.setItem(TOURNAMENT_HISTORY_KEY, JSON.stringify(history));
  renderTournamentHistory(history);
  return true;
}

/**
 * Bouton « Enregistrer dans l'historique ».
 * @returns {boolean} false si aucun tournoi n'est en cours (rien à enregistrer)
 */
function saveTournamentToHistory() {
  return storeTournamentInHistory(getTournamentState());
}

/**
 * Archivage automatique du tournoi affiché, juste avant qu'il soit remplacé
 * (nouvelles poules, chargement depuis l'historique).
 * @returns {boolean} true s'il a été rangé
 */
function archiveCurrentTournament() {
  return storeTournamentInHistory(getTournamentState(), { auto: true });
}

/**
 * @param {Array} [history] - déjà en mémoire chez l'appelant (sauvegarde,
 *   suppression) ? On lui évite un aller-retour localStorage.getItem +
 *   JSON.parse inutile en le passant directement, plutôt que de le relire.
 */
function renderTournamentHistory(history = getTournamentHistory()) {
  if (!elTournamentHistoryList) return;
  const btnClear = document.getElementById("clearTournamentHistoryBtn");
  // Rien à vider : bouton masqué plutôt que grisé.
  if (btnClear) btnClear.hidden = !history.length;
  if (!history.length) {
    elTournamentHistoryList.innerHTML = `<p class="subtle">Aucun tournoi enregistré pour l'instant. Un tournoi avec au moins un score y est rangé automatiquement quand vous en démarrez un autre.</p>`;
    return;
  }

  elTournamentHistoryList.innerHTML = history.map(item => `
    <article class="history-card">
      <div class="h-top"><span class="h-name">${escapeHtml(item.date)}</span></div>
      <div class="h-meta"><span><b>${Number(item.teamsCount)}</b> équipe${item.teamsCount > 1 ? "s" : ""}</span><span><b>${Number(item.numPools)}</b> poule${item.numPools > 1 ? "s" : ""}</span></div>
      <div class="history-actions">
        <button type="button" class="secondary load-tournament-hist-btn" data-id="${escapeHtml(item.id)}">Charger</button>
        <button type="button" class="secondary danger del-tournament-hist-btn" data-id="${escapeHtml(item.id)}">Supprimer</button>
      </div>
    </article>
  `).join("");
}
