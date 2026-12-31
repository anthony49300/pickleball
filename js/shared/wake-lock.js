"use strict";

// =============================================================================
// ÉCRAN MAINTENU ALLUMÉ (Wake Lock) PENDANT LE JEU
// =============================================================================
// Au bord du terrain, le téléphone posé ne doit pas se mettre en veille entre
// deux saisies de score. L'écran reste allumé quand les deux conditions sont
// réunies :
//   - l'écran Jouer est affiché (signalé par showScreen, shell.js) ;
//   - la session (Rotation) ou le tournoi n'est pas fini (signalé par
//     refreshPlayView, js/app/navigation.js, et refreshTournamentNav,
//     js/tournament/navigation.js).
// Le navigateur libère le verrou quand la page passe en arrière-plan : il est
// redemandé au retour (visibilitychange). Tout échec est silencieux (API
// absente en file:// ou sur un vieux navigateur, refus, batterie faible) :
// l'app marche exactement comme avant.

const wakeLockContext = { onPlayScreen: false, unfinished: false };
let wakeLockSentinel = null;
let wakeLockRequesting = false;

function screenWakeLockWanted() {
  return wakeLockContext.onPlayScreen && wakeLockContext.unfinished && document.visibilityState === "visible";
}

/** Demande ou libère le verrou selon le contexte actuel. */
async function syncScreenWakeLock() {
  if (!screenWakeLockWanted()) {
    const sentinel = wakeLockSentinel;
    wakeLockSentinel = null;
    if (sentinel) {
      try { await sentinel.release(); } catch { /* déjà libéré */ }
    }
    return;
  }
  if (wakeLockSentinel || wakeLockRequesting || typeof navigator.wakeLock?.request !== "function") return;
  wakeLockRequesting = true;
  try {
    const sentinel = await navigator.wakeLock.request("screen");
    sentinel.addEventListener("release", () => {
      if (wakeLockSentinel === sentinel) wakeLockSentinel = null;
    });
    wakeLockSentinel = sentinel;
  } catch {
    // Refusé ou non pris en charge : l'écran se mettra en veille comme avant.
  } finally {
    wakeLockRequesting = false;
  }
  // Le contexte a pu changer pendant la demande (autre écran, score final...).
  if (wakeLockSentinel && !screenWakeLockWanted()) syncScreenWakeLock();
}

/**
 * Met à jour le contexte (écran affiché, jeu fini ou non) puis le verrou.
 * @param {{onPlayScreen?: boolean, unfinished?: boolean}} patch
 */
function setWakeLockContext(patch) {
  Object.assign(wakeLockContext, patch);
  syncScreenWakeLock();
}

document.addEventListener("visibilitychange", syncScreenWakeLock);
