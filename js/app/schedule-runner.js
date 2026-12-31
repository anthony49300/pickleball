"use strict";

// =============================================================================
// LANCEMENT DU CALCUL DU PLANNING (worker, ou dans la page en secours)
// =============================================================================
// Le format équilibré est calculé dans un Web Worker (schedule-worker.js) :
// la page reste utilisable, une barre de progression s'affiche pour un calcul
// qui dure, et « Annuler » l'arrête net. Le worker exécute exactement le même
// algorithm.js que la page : planning identique.
//
// Secours, calcul dans la page comme avant : page ouverte en file:// (les
// navigateurs y refusent les workers), navigateur sans Worker, ou worker qui
// ne se charge pas.

/** Calcul arrêté par « Annuler ». */
class ScheduleCancelled extends Error {}

function canUseScheduleWorker() {
  return typeof Worker === "function" && window.location.protocol !== "file:";
}

/**
 * @param {Array} args - arguments de scheduleRotations (sans le rappel de progression)
 * @param {{onProgress?: (done: number, total: number) => void}} [opts]
 * @returns {{promise: Promise<Object>, cancel: Function, usesWorker: boolean}}
 *   promise rejetée avec ScheduleCancelled après cancel()
 */
function runScheduleRotations(args, { onProgress } = {}) {
  const runInPage = () => scheduleRotations(...args, onProgress || null);
  const inPage = () => {
    let promise;
    try {
      promise = Promise.resolve(runInPage());
    } catch (err) {
      promise = Promise.reject(err);
    }
    return { promise, cancel() {}, usesWorker: false };
  };
  if (!canUseScheduleWorker()) return inPage();

  let worker;
  try {
    worker = new Worker("js/app/schedule-worker.js");
  } catch {
    return inPage();
  }

  let settled = false;
  let rejectRun = null;
  const promise = new Promise((resolve, reject) => {
    rejectRun = reject;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      fn(value);
    };
    worker.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === "progress") onProgress?.(msg.done, msg.total);
      else if (msg.type === "done") finish(resolve, msg.result);
      else if (msg.type === "error") finish(reject, new Error(msg.message));
    };
    // Worker introuvable ou refusé : calcul dans la page.
    worker.onerror = (event) => {
      event.preventDefault();
      if (settled) return;
      settled = true;
      worker.terminate();
      try {
        resolve(runInPage());
      } catch (err) {
        reject(err);
      }
    };
    worker.postMessage({ id: 1, args });
  });
  return {
    promise,
    usesWorker: true,
    cancel() {
      if (settled) return;
      settled = true;
      worker.terminate();
      rejectRun(new ScheduleCancelled("Calcul annulé"));
    }
  };
}

/**
 * Barre de progression (#scheduleProgress, index.html), affichée seulement
 * si le calcul dure plus d'un instant (pas de clignotement pour un petit
 * planning).
 * @returns {{update: Function, onCancel: Function, close: Function}}
 */
function openScheduleProgress() {
  const box = document.getElementById("scheduleProgress");
  const bar = document.getElementById("scheduleProgressBar");
  const text = document.getElementById("scheduleProgressText");
  const cancelBtn = document.getElementById("scheduleCancelBtn");
  let cancel = null;
  const onClick = () => cancel?.();
  cancelBtn?.addEventListener("click", onClick);
  if (bar) { bar.max = 1; bar.value = 0; }
  if (text) text.textContent = "Calcul du planning…";
  const showTimer = setTimeout(() => {
    if (box) box.hidden = false;
    cancelBtn?.focus();
  }, 300);
  return {
    update(done, total) {
      if (bar) { bar.max = total; bar.value = done; }
      if (text) text.textContent = `Calcul du planning… tour ${done} sur ${total}`;
    },
    onCancel(fn) { cancel = fn; },
    close() {
      clearTimeout(showTimer);
      cancelBtn?.removeEventListener("click", onClick);
      if (box) box.hidden = true;
    }
  };
}
