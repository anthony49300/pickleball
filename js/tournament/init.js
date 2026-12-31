"use strict";

// =============================================================================
// MODE TOURNOI — INITIALISATION
// =============================================================================

// Forcer la sauvegarde instantanée avant toute fermeture/rechargement de la page
// (sauf juste après une réinitialisation complète, voir events.js).
window.addEventListener("beforeunload", () => {
  if (window.__PT_RESETTING__) return;
  autoSaveTournamentState();
});

window.addEventListener("DOMContentLoaded", () => {
  renderImportGroupOptions();
  renderTournamentHistory();

  // Lien de partage (?d=...) prioritaire sur l'autosave, même principe que
  // le mode Rotation (voir js/app/init.js) : un tournoi ouvert via un lien
  // partagé écrase ce qui était éventuellement déjà en cours sur cet appareil.
  const params = new URLSearchParams(window.location.search);
  const sharedData = params.get("d");
  // Mode démo sans tournoi de démo encore enregistré : équipes à créer.
  const demoNeedsSeed = isDemoMode() && !sharedData && !appStorage.getItem(TOURNAMENT_STORAGE_KEY);

  if (sharedData) {
    // Retire "?d=..." de l'URL une fois appliqué (sans recharger la page) :
    // sinon, un rechargement ultérieur (accidentel, ou l'onglet restauré par
    // le navigateur) réappliquerait ce même instantané figé au moment du
    // partage, effaçant silencieusement toute la progression faite depuis
    // (déjà pourtant sauvegardée dans l'autosave entre-temps).
    window.history.replaceState({}, "", window.location.origin + window.location.pathname);

    try {
      // Lien démesuré (bien au-delà d'un vrai tournoi) : refusé d'emblée.
      if (sharedData.length > MAX_SHARED_DATA_LENGTH) throw new Error("Lien de partage trop long.");
      const jsonString = LZString.decompressFromEncodedURIComponent(sharedData);
      const report = {};
      const parsed = JSON.parse(jsonString);
      // Le tournoi en cours sur cet appareil est rangé dans l'historique
      // avant d'être remplacé par celui du lien (voir js/shared/archive.js).
      archiveSavedTournament();
      applyTournamentState(parsed, report);
      if (report.clamped) showTournamentImportClampedWarning();
      autoSaveTournamentState();
    } catch (e) {
      console.error(e);
      alertModal("Lien de partage invalide ou corrompu.", { title: "Lien invalide", icon: "⚠️" });
      loadTournamentState();
    }
  } else {
    loadTournamentState();
  }

  // Démo (voir js/shared/storage.js) : 8 équipes fictives, prêtes à être
  // réparties en poules.
  if (demoNeedsSeed) {
    elTeams.value = ["Camille & Hugo", "Inès & Jules", "Léa & Malik", "Nina & Oscar", "Paul & Zoé", "Rose & Sami", "Théo & Lina", "Yanis & Clara"].join("\n");
    autoSaveTournamentState();
  }

  updateTeamCountBadge();
  renderIndividualPlayerLevels();

  // Écran et phase à afficher (voir navigation.js), une fois l'état restauré.
  initTournamentNavigation();
});

/** Range dans l'historique le tournoi de l'autosave, une fois nettoyé. */
function archiveSavedTournament() {
  try {
    const raw = JSON.parse(appStorage.getItem(TOURNAMENT_STORAGE_KEY) || "null");
    if (raw) storeTournamentInHistory(sanitizeTournamentState(raw), { auto: true });
  } catch {
    // Autosave illisible : rien à ranger.
  }
}
