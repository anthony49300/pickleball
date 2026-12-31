"use strict";

// =============================================================================
// CALCUL DU PLANNING HORS DE LA PAGE (Web Worker)
// =============================================================================
// Un gros planning (beaucoup de joueurs, de terrains et de tours, recherche
// élargie) peut demander plusieurs secondes de calcul : dans la page, il
// figeait l'écran. Ce worker exécute scheduleRotations (algorithm.js, le même
// fichier que la page) et envoie sa progression après chaque tour ; la page
// peut l'arrêter à tout moment (bouton « Annuler », voir schedule-runner.js).
//
// Messages reçus : { id, args } (arguments de scheduleRotations, sans le
// rappel de progression). Messages envoyés :
//   { id, type: "progress", done, total }
//   { id, type: "done", result }
//   { id, type: "error", message }

/* global importScripts -- fournie aux workers */
importScripts("algorithm.js");

// Les tables indexées par nom de joueur arrivent comme objets ordinaires (la
// copie entre la page et le worker perd leur absence de prototype) : on les
// remet sans prototype, comme dans la page, pour qu'un nom comme
// « __proto__ » reste un nom ordinaire.
function nullProtoCopy(obj) {
  return obj && typeof obj === "object" ? Object.assign(Object.create(null), obj) : obj;
}

self.onmessage = (event) => {
  const { id, args } = event.data || {};
  const [players, numCourts, numRounds, seedText, options, presenceMap, frozenRounds, levelsMap, priorCounts] = args || [];
  try {
    const result = scheduleRotations(
      players, numCourts, numRounds, seedText, options,
      nullProtoCopy(presenceMap), frozenRounds, nullProtoCopy(levelsMap), priorCounts,
      (done, total) => self.postMessage({ id, type: "progress", done, total })
    );
    self.postMessage({ id, type: "done", result });
  } catch (err) {
    self.postMessage({ id, type: "error", message: err?.message || String(err) });
  }
};
