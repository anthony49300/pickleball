"use strict";

// =============================================================================
// STOCKAGE DES DONNÉES ET MODE DÉMO
// =============================================================================
// Toutes les données de l'app (session, historique, groupes, mémoire des
// semaines, tournoi) passent par appStorage plutôt que directement par
// localStorage. En mode démo (« Essayer avec des joueurs fictifs »), elles
// sont rangées sous des clés à part (préfixe "pb_demo:") : la démo ne lit
// ni ne modifie jamais les vraies données de l'appareil. L'identité visuelle
// et le thème (js/shared/theme.js) restent communs aux deux.
//
// Le mode démo vaut pour l'onglet (sessionStorage) : il suit la navigation
// entre Rotation et Tournoi, et s'arrête avec « Quitter la démo » ou à la
// fermeture de l'onglet. Il démarre avec ?demo=1 dans l'adresse.

const DEMO_STORAGE_PREFIX = "pb_demo:";

/** "start" (démo lancée par ce chargement), "on" (démo en cours) ou "off". */
const DEMO_MODE = (() => {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("demo") === "1") {
      sessionStorage.setItem("pb_demo", "1");
      params.delete("demo");
      const rest = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
      return "start";
    }
    return sessionStorage.getItem("pb_demo") === "1" ? "on" : "off";
  } catch {
    return "off";
  }
})();

/** Efface toutes les données de démo (jamais les vraies). */
function clearDemoStorage() {
  try {
    // Liste relevée AVANT de supprimer : l'ordre des clés peut changer à
    // chaque suppression, et un parcours par index en sautait certaines.
    Object.keys(localStorage)
      .filter(key => key.startsWith(DEMO_STORAGE_PREFIX))
      .forEach(key => localStorage.removeItem(key));
  } catch {
    // Stockage indisponible : rien à effacer.
  }
}

// Chaque nouvelle démo repart de zéro.
if (DEMO_MODE === "start") clearDemoStorage();

// Stockage gelé (sortie de la démo, import d'une sauvegarde juste avant le
// rechargement de la page) : la sauvegarde automatique de fermeture de page
// (beforeunload) ne doit plus rien écrire.
let appStorageFrozen = false;

function freezeAppStorage() {
  appStorageFrozen = true;
}

// Stockage persistant : après le premier vrai enregistrement (jamais en
// démo), on demande au navigateur de ne pas effacer les données de l'app
// quand l'appareil manque de place. Une seule demande par page ; refus ou
// API absente (file://, vieux navigateur) sans conséquence.
let persistRequested = false;

function requestPersistentStorage() {
  if (persistRequested || DEMO_MODE !== "off") return;
  persistRequested = true;
  try {
    const storage = navigator.storage;
    if (typeof storage?.persist !== "function") return;
    Promise.resolve(typeof storage.persisted === "function" ? storage.persisted() : false)
      .then(already => (already ? true : storage.persist()))
      .catch(() => {});
  } catch {
    // Rien à faire.
  }
}

const appStorage = {
  key(name) {
    return DEMO_MODE === "off" ? name : DEMO_STORAGE_PREFIX + name;
  },
  getItem(name) {
    return localStorage.getItem(this.key(name));
  },
  setItem(name, value) {
    if (appStorageFrozen) return;
    localStorage.setItem(this.key(name), value);
    requestPersistentStorage();
  },
  removeItem(name) {
    localStorage.removeItem(this.key(name));
  }
};

function isDemoMode() {
  return DEMO_MODE !== "off";
}

/** Adresse qui lance la démo sur la page actuelle. */
function demoUrl() {
  return `${window.location.pathname}?demo=1`;
}

/** Quitte la démo : ses données sont effacées, les vraies données reviennent. */
function leaveDemo() {
  freezeAppStorage();
  clearDemoStorage();
  try {
    sessionStorage.removeItem("pb_demo");
  } catch {
    // Rien à faire.
  }
  window.location.href = window.location.pathname;
}

// Entrée « Essayer la démo » du menu ⋮ (masquée pendant la démo).
window.addEventListener("DOMContentLoaded", () => {
  const menuBtn = document.getElementById("demoMenuBtn");
  if (!menuBtn) return;
  if (DEMO_MODE !== "off") menuBtn.hidden = true;
  else menuBtn.addEventListener("click", () => { window.location.href = demoUrl(); });
});

// Bandeau permanent en mode démo, en haut de chaque page.
if (DEMO_MODE !== "off") {
  window.addEventListener("DOMContentLoaded", () => {
    const banner = document.createElement("div");
    banner.className = "demo-banner";
    banner.setAttribute("role", "status");
    const text = document.createElement("span");
    text.textContent = "Mode démo : joueurs fictifs, vos vraies données ne sont pas touchées.";
    const quit = document.createElement("button");
    quit.type = "button";
    quit.id = "leaveDemoBtn";
    quit.textContent = "Quitter la démo";
    quit.addEventListener("click", leaveDemo);
    banner.append(text, quit);
    document.body.prepend(banner);
    document.documentElement.classList.add("is-demo");
  });
}
