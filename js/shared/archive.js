"use strict";

// =============================================================================
// ARCHIVAGE AUTOMATIQUE DANS L'HISTORIQUE
// =============================================================================
// Une session (Rotation) ou un tournoi qui a au moins un score complet est
// rangé dans l'historique juste avant d'être remplacé : nouvelle session,
// nouvelles poules, chargement depuis l'historique, ouverture d'un lien de
// partage. Plus besoin de penser à « Enregistrer dans l'historique ».
//
// Une même session n'a jamais deux entrées : elle est reconnue à son
// identifiant (sid en Rotation, tournamentId en Tournoi) et son entrée est
// mise à jour (et remontée en tête). Une ancienne session enregistrée sans
// identifiant est reconnue à sa graine, comme avant.
//
// En mode démo, appStorage range l'historique sous des clés à part (voir
// storage.js) : une session de démo n'atteint jamais le vrai historique.
//
// Fonctions pures (sans DOM ni stockage) : testées dans tests/security.test.js.

const HISTORY_MAX_ITEMS = 20;

const isScore = (v) => Number.isInteger(v) && v >= 0;

/** Au moins un match de la session Rotation a ses deux scores. */
function rotationStateHasCompleteScore(state) {
  const scores = state?.sc;
  if (!scores || typeof scores !== "object") return false;
  return Object.values(scores).some(entry => entry && isScore(entry["1"]) && isScore(entry["2"]));
}

/** Au moins un match du tournoi (poule, phase finale ou consolante) a ses deux scores. */
function tournamentStateHasCompleteScore(state) {
  const tournament = state?.tournament;
  if (!tournament) return false;
  const full = (s) => s && isScore(s.a) && isScore(s.b);
  const anyFull = (scores) => !!scores && typeof scores === "object" && Object.values(scores).some(full);
  if ((tournament.pools || []).some(pool => anyFull(pool?.scores))) return true;
  return [tournament.finalPhase, tournament.consolationPhase]
    .some(phase => (phase?.segments || []).some(seg => anyFull(seg?.scores)));
}

/** L'entrée d'historique `item` est-elle la session Rotation `state` ? */
function isSameRotationSession(item, state) {
  if (state?.sid) return item?.state?.sid === state.sid;
  return !item?.state?.sid && !!state?.s && item?.seed === state.s;
}

/**
 * Ajoute `entry` en tête de l'historique, à la place de l'entrée de la même
 * session s'il y en a une (son identifiant d'entrée est conservé : les
 * boutons Charger/Supprimer déjà affichés restent valables).
 * @param {Array} history
 * @param {Object} entry - nouvelle entrée, sans id
 * @param {(item: Object) => boolean} isSame
 * @param {number} now - identifiant d'une entrée nouvelle (Date.now())
 * @returns {Array} nouvel historique (au plus HISTORY_MAX_ITEMS entrées)
 */
function upsertHistoryEntry(history, entry, isSame, now) {
  const list = Array.isArray(history) ? history.slice() : [];
  const index = list.findIndex(isSame);
  let id = now;
  if (index !== -1) {
    id = list[index].id;
    list.splice(index, 1);
  } else {
    while (list.some(item => item.id === id)) id++;
  }
  list.unshift({ id, ...entry });
  return list.slice(0, HISTORY_MAX_ITEMS);
}

/** Date affichée sur une carte d'historique (« 12 juil., 18:30 »). */
function historyDateLabel(date = new Date()) {
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
