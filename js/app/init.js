"use strict";

// =============================================================================
// INITIALISATION ET SAUVEGARDE ULTIME A LA FERMETURE DE PAGE
// =============================================================================

// Forcer la sauvegarde instantanée avant toute recharge ou fermeture de la page
window.addEventListener("beforeunload", () => {
  autoSaveState();
});

window.addEventListener("DOMContentLoaded", () => {
  if (!elSeed.value) elSeed.value = generateSeed();
  renderHistory();
  renderPlayerGroups();

  const params = new URLSearchParams(window.location.search);
  const sharedData = params.get("d");
  // Mode démo sans session de démo encore enregistrée (démo lancée à
  // l'instant, ou depuis la page Tournoi) : session fictive à créer.
  const demoNeedsSeed = isDemoMode() && !sharedData && !appStorage.getItem("pb_autosave");

  if (sharedData) {
    // Retire "?d=..." de l'URL une fois appliqué (sans recharger la page) :
    // sinon, un rechargement ultérieur (accidentel, ou l'onglet restauré par
    // le navigateur) réappliquerait ce même instantané figé au moment du
    // partage, effaçant silencieusement toute la progression faite depuis
    // (déjà pourtant sauvegardée dans pb_autosave entre-temps).
    window.history.replaceState({}, "", window.location.origin + window.location.pathname);

    try {
      // Lien démesuré (bien au-delà d'une vraie session) : refusé d'emblée.
      if (sharedData.length > MAX_SHARED_DATA_LENGTH) throw new Error("Lien de partage trop long.");
      const jsonString = LZString.decompressFromEncodedURIComponent(sharedData);
      // Réglages du mode expert du lien ignorés (on garde ceux de cet
      // appareil), coût du planning vérifié : voir prepareSharedRotationState.
      let recipient = null;
      try {
        recipient = JSON.parse(appStorage.getItem("pb_autosave") || "null");
      } catch {
        recipient = null;
      }
      const shared = prepareSharedRotationState(JSON.parse(jsonString), recipient);
      // La session en cours sur cet appareil est rangée dans l'historique
      // avant d'être remplacée par celle du lien (voir js/shared/archive.js).
      archiveSavedSession(recipient);
      loadState(shared.state);
      if (shared.clamped) prependWarning(IMPORT_CLAMPED_MESSAGE);
      // Planning partagé : on garde sa graine (voir le bouton Générer).
      window.__PB_SEED_PINNED__ = true;
      autoSaveState();
    } catch (e) {
      console.error(e);
      if (elError) {
        elError.hidden = false;
        elError.textContent = "Lien de partage invalide ou corrompu.";
      }
      renderEmptyState();
    }
  } else {
    const saved = appStorage.getItem("pb_autosave");
    if (saved) {
      try {
        loadState(JSON.parse(saved));
      } catch (e) { 
        console.error("Erreur lecture autosave", e); 
        syncPresenceInputs();
        renderEmptyState();
      }
    } else {
      syncPresenceInputs();
      renderEmptyState();
    }
  }

  // Démo (voir js/shared/storage.js) : session fictive toute prête,
  // enregistrée à part des vraies données.
  if (demoNeedsSeed) seedRotationDemo();

  renderPairMemoryInfo();

  // Écran à afficher (voir navigation.js), une fois la session restaurée.
  initNavigation();
});

/**
 * Range dans l'historique une session lue depuis l'autosave (avant ouverture
 * d'un lien de partage), une fois nettoyée comme toute donnée relue.
 */
function archiveSavedSession(raw) {
  if (!raw) return;
  try {
    storeSessionInHistory(sanitizeRotationState(raw), { auto: true });
  } catch {
    // Autosave illisible : rien à ranger.
  }
}

/**
 * Données de la démo : 10 joueurs fictifs avec leurs niveaux, un planning de
 * 8 tours sur 2 terrains dont les 3 premiers sont notés, et un groupe.
 */
function seedRotationDemo() {
  const players = ["Camille", "Hugo", "Inès", "Jules", "Léa", "Malik", "Nina", "Oscar", "Paul", "Zoé"];
  const levels = { Camille: 4, Hugo: 2, Inès: 5, Jules: 3, Léa: 4, Malik: 2, Nina: 3, Oscar: 5, Paul: 1, Zoé: 3 };
  loadState({ p: players.join("\n"), c: "2", r: "8", s: generateSeed(), lv: levels, bv: 2, sid: newSessionId() });

  const result = window.__PB_LAST_RESULT__;
  if (result) {
    result.rounds.slice(0, 3).forEach((matches, r) => matches.forEach((match, m) => {
      writeMatchScore(window.__PB_SCORES__, r, match, "1", 11);
      writeMatchScore(window.__PB_SCORES__, r, match, "2", 4 + ((r * 2 + m * 3) % 6));
    }));
    // Réaffichage avec les scores (le planning enregistré est rejoué tel quel).
    loadState(getCurrentState());
  }
  savePlayerGroupsToStorage([{ id: Date.now(), name: "Groupe démo", players, levels }]);
  renderPlayerGroups();
  autoSaveState();
}
