"use strict";

// =============================================================================
// SAUVEGARDE ET RESTAURATION DE TOUTES LES DONNÉES (menu ⋮)
// =============================================================================
// « Exporter mes données » produit un fichier JSON versionné avec tout ce que
// l'app garde sur l'appareil : session et tournoi en cours, historiques,
// groupes de joueurs, mémoire « Varier d'une semaine à l'autre » et
// préférences d'affichage. Partagé avec la feuille de partage du téléphone
// quand c'est possible, téléchargé sinon.
//
// « Importer une sauvegarde » relit un tel fichier : taille bornée, format
// vérifié, chaque partie nettoyée par js/shared/sanitize.js comme un lien de
// partage. Un résumé est affiché, puis au choix :
//   - Fusionner : les données de l'appareil sont gardées, celles de la
//     sauvegarde s'y ajoutent (sessions, tournois, groupes absents) ;
//   - Remplacer : tout est remplacé par la sauvegarde (après confirmation).
// L'écriture est tout ou rien : en cas d'échec (stockage plein...), les
// anciennes valeurs sont remises et rien n'a changé.
//
// La partie « données » (buildBackup, parseBackup, planImport,
// writeImportPlan) n'utilise ni DOM ni stockage direct : testée dans
// tests/security.test.js.

const BACKUP_APP_ID = "jf-pickleball";
const BACKUP_FORMAT = 1;
const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

/** Clé de stockage (appStorage) de chaque partie de la sauvegarde. */
const BACKUP_KEYS = {
  rotation: "pb_autosave",
  rotationHistory: "pb_history",
  groups: "pb_player_groups",
  pairMemory: "pb_pair_memory",
  tournament: "pb_tournament_autosave",
  tournamentHistory: "pb_tournament_history"
};
/** Préférences d'affichage : communes à la démo et aux vraies données (voir theme.js). */
const PREFERENCE_KEYS = { theme: "pb_theme", skin: "pb_skin" };

// Borne de sanitizePairMemory (la mémoire elle-même en garde moins, voir state-and-groups.js).
const BACKUP_PAIR_MEMORY_MAX = 12;

/** Erreur à montrer telle quelle à l'utilisateur. */
class BackupError extends Error {}

function parseJsonOrNull(text) {
  if (typeof text !== "string" || !text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function cleanOrNull(fn, raw, report) {
  if (raw == null) return null;
  try { return fn(raw, report); } catch { return null; }
}

/**
 * Données nettoyées à partir des valeurs brutes (texte JSON) de chaque clé.
 * @param {(key: string) => (string|null)} read
 */
function readBackupData(read) {
  return {
    rotation: cleanOrNull(sanitizeRotationState, parseJsonOrNull(read(BACKUP_KEYS.rotation))),
    rotationHistory: sanitizeRotationHistory(parseJsonOrNull(read(BACKUP_KEYS.rotationHistory))),
    groups: sanitizePlayerGroups(parseJsonOrNull(read(BACKUP_KEYS.groups))),
    pairMemory: sanitizePairMemory(parseJsonOrNull(read(BACKUP_KEYS.pairMemory))),
    tournament: cleanOrNull(sanitizeTournamentState, parseJsonOrNull(read(BACKUP_KEYS.tournament))),
    tournamentHistory: sanitizeTournamentHistory(parseJsonOrNull(read(BACKUP_KEYS.tournamentHistory)))
  };
}

/**
 * Contenu du fichier de sauvegarde.
 * @param {(key: string) => (string|null)} read - lecture d'une clé de données
 * @param {{theme?: string, skin?: string}} preferences
 * @param {{version: string, now: Date}} meta
 */
function buildBackup(read, preferences, { version, now }) {
  return {
    app: BACKUP_APP_ID,
    format: BACKUP_FORMAT,
    version,
    exportedAt: now.toISOString(),
    data: readBackupData(read),
    preferences: sanitizePreferences(preferences)
  };
}

/**
 * Lit et valide le texte d'un fichier de sauvegarde.
 * @param {string} text
 * @returns {{data: Object, preferences: Object, version: string, exportedAt: string, ignored: number, clamped: boolean}}
 * @throws {BackupError} message lisible si le fichier est refusé
 */
function parseBackup(text) {
  if (typeof text !== "string") throw new BackupError("Fichier illisible.");
  if (text.length > MAX_BACKUP_BYTES) throw new BackupError("Fichier trop volumineux pour une sauvegarde JF Pickleball.");
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError("Ce fichier n'est pas une sauvegarde JF Pickleball (contenu illisible).");
  }
  if (!isPlainObject(raw) || raw.app !== BACKUP_APP_ID || !Number.isInteger(raw.format) || raw.format < 1) {
    throw new BackupError("Ce fichier n'est pas une sauvegarde JF Pickleball.");
  }
  if (raw.format > BACKUP_FORMAT) {
    throw new BackupError("Cette sauvegarde vient d'une version plus récente de l'application : mettez-la à jour avant de l'importer.");
  }
  const d = isPlainObject(raw.data) ? raw.data : {};
  const report = {};
  const strict = (fn, value, label) => {
    if (value == null) return null;
    try {
      return fn(value, report);
    } catch {
      throw new BackupError(`Sauvegarde abîmée : ${label} illisible. Rien n'a été importé.`);
    }
  };
  const data = {
    rotation: strict(sanitizeRotationState, d.rotation, "la session en cours"),
    rotationHistory: sanitizeRotationHistory(d.rotationHistory),
    groups: sanitizePlayerGroups(d.groups),
    pairMemory: sanitizePairMemory(d.pairMemory),
    tournament: strict(sanitizeTournamentState, d.tournament, "le tournoi en cours"),
    tournamentHistory: sanitizeTournamentHistory(d.tournamentHistory)
  };
  const length = (v) => (Array.isArray(v) ? v.length : 0);
  const ignored = ["rotationHistory", "groups", "pairMemory", "tournamentHistory"]
    .reduce((n, k) => n + Math.max(0, length(d[k]) - data[k].length), 0);
  return {
    data,
    preferences: sanitizePreferences(raw.preferences),
    version: typeof raw.version === "string" ? raw.version.slice(0, 20) : "",
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt.slice(0, 40) : "",
    ignored,
    clamped: !!report.clamped
  };
}

/** Lignes du résumé affiché avant l'import. */
function describeBackup(parsed) {
  const { data, preferences } = parsed;
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const lines = [];
  if (data.rotation) lines.push(`Session en cours : ${plural(countPlayerNames(data.rotation.p || ""), "joueur", "joueurs")}`);
  lines.push(`Historique des sessions : ${plural(data.rotationHistory.length, "session", "sessions")}`);
  if (data.tournament?.tournament) lines.push(`Tournoi en cours : ${plural(data.tournament.tournament.teams?.length || 0, "équipe", "équipes")}`);
  lines.push(`Historique des tournois : ${plural(data.tournamentHistory.length, "tournoi", "tournois")}`);
  lines.push(`Groupes de joueurs : ${data.groups.length}`);
  if (data.pairMemory.length) lines.push(`Mémoire des semaines passées : ${plural(data.pairMemory.length, "session", "sessions")}`);
  if (preferences.theme || preferences.skin) lines.push("Préférences d'affichage");
  if (parsed.ignored) lines.push(`(${plural(parsed.ignored, "entrée illisible ignorée", "entrées illisibles ignorées")})`);
  return lines;
}

/** Identité d'une entrée d'historique de tournoi. */
const sameTournamentEntry = (a, b) => (a.tournamentId && b.tournamentId ? a.tournamentId === b.tournamentId : a.id === b.id);

/** Historique fusionné : entrées de l'appareil gardées, nouvelles ajoutées, plus récentes d'abord. */
function mergeHistories(local, incoming, isSame) {
  const merged = local.slice();
  for (const item of incoming) {
    if (merged.some(existing => isSame(existing, item))) continue;
    let id = item.id;
    while (merged.some(existing => existing.id === id)) id++;
    merged.push({ ...item, id });
  }
  return merged.sort((a, b) => b.id - a.id).slice(0, HISTORY_MAX_ITEMS);
}

/**
 * Valeurs à écrire pour chaque partie, selon le mode.
 * @param {Object} local - readBackupData de l'appareil
 * @param {Object} localPrefs
 * @param {{data: Object, preferences: Object}} incoming - parseBackup
 * @param {"merge"|"replace"} mode
 * @param {number} now - identifiant d'une entrée d'historique créée (Date.now())
 * @returns {{data: Object, preferences: Object}} null = clé à effacer
 */
function planImport(local, localPrefs, incoming, mode, now) {
  const inc = incoming.data;
  if (mode === "replace") {
    return { data: { ...inc }, preferences: { ...incoming.preferences } };
  }

  let rotationHistory = mergeHistories(local.rotationHistory, inc.rotationHistory, (a, b) => isSameRotationSession(a, b.state));
  // Session en cours : celle de l'appareil est gardée ; celle de la
  // sauvegarde, si elle est différente et notée, rejoint l'historique.
  if (local.rotation && inc.rotation && !isSameRotationSession({ seed: local.rotation.s, state: local.rotation }, inc.rotation)
      && rotationStateHasCompleteScore(inc.rotation)) {
    const entry = { date: "Importée", seed: inc.rotation.s, playersCount: countPlayerNames(inc.rotation.p || ""), roundsCount: inc.rotation.r ?? "", state: inc.rotation };
    if (!rotationHistory.some(item => isSameRotationSession(item, inc.rotation))) {
      rotationHistory = mergeHistories(rotationHistory, [{ id: now, ...entry }], () => false);
    }
  }

  let tournamentHistory = mergeHistories(local.tournamentHistory, inc.tournamentHistory, sameTournamentEntry);
  const localT = local.tournament?.tournament;
  const incT = inc.tournament?.tournament;
  if (localT && incT && localT.tournamentId !== incT.tournamentId && tournamentStateHasCompleteScore(inc.tournament)) {
    const entry = { id: now, tournamentId: incT.tournamentId, date: "Importé", teamsCount: incT.teams?.length || 0, numPools: incT.numPools || 1, state: inc.tournament };
    if (!tournamentHistory.some(item => sameTournamentEntry(item, entry))) {
      tournamentHistory = mergeHistories(tournamentHistory, [entry], () => false);
    }
  }

  const groupKey = (g) => g.name.trim().toLocaleLowerCase("fr");
  const groups = local.groups.slice();
  for (const g of inc.groups) {
    if (groups.some(existing => groupKey(existing) === groupKey(g))) continue;
    let id = g.id;
    while (groups.some(existing => existing.id === id)) id++;
    groups.push({ ...g, id });
  }

  const pairMemory = local.pairMemory.concat(inc.pairMemory.filter(e => !local.pairMemory.some(l => l.sid === e.sid)))
    .sort((a, b) => b.at - a.at)
    .slice(0, BACKUP_PAIR_MEMORY_MAX);

  return {
    data: {
      rotation: local.rotation || inc.rotation,
      rotationHistory,
      groups: groups.slice(0, SANITIZE_LIMITS.maxGroups),
      pairMemory,
      tournament: local.tournament || inc.tournament,
      tournamentHistory
    },
    preferences: { ...incoming.preferences, ...sanitizePreferences(localPrefs) }
  };
}

/**
 * Écrit un plan d'import, tout ou rien : en cas d'erreur, chaque clé
 * retrouve sa valeur d'avant et l'erreur est relancée.
 * @param {{data: Object, preferences: Object}} plan
 * @param {{get: Function, set: Function, remove: Function}} dataStore - clés de données
 * @param {{get: Function, set: Function, remove: Function}} prefStore - préférences
 */
function writeImportPlan(plan, dataStore, prefStore) {
  const writes = [];
  for (const [part, key] of Object.entries(BACKUP_KEYS)) {
    const value = plan.data[part];
    const empty = value == null || (Array.isArray(value) && value.length === 0);
    writes.push({ store: dataStore, key, value: empty ? null : JSON.stringify(value) });
  }
  for (const [pref, key] of Object.entries(PREFERENCE_KEYS)) {
    writes.push({ store: prefStore, key, value: plan.preferences[pref] ?? null });
  }
  const before = writes.map(w => ({ ...w, value: w.store.get(w.key) }));
  try {
    for (const w of writes) {
      if (w.value == null) w.store.remove(w.key);
      else w.store.set(w.key, w.value);
    }
  } catch (err) {
    for (const w of before) {
      try {
        if (w.value == null) w.store.remove(w.key);
        else w.store.set(w.key, w.value);
      } catch {
        // On remet tout ce qui peut l'être.
      }
    }
    throw err;
  }
}

// =============================================================================
// INTERFACE (menu ⋮) : rien à faire sur une page sans ces boutons
// =============================================================================

const backupDataStore = {
  get: (key) => appStorage.getItem(key),
  set: (key, value) => appStorage.setItem(key, value),
  remove: (key) => appStorage.removeItem(key)
};
const backupPrefStore = {
  get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => localStorage.setItem(key, value),
  remove: (key) => localStorage.removeItem(key)
};
const currentPreferences = () => ({ theme: backupPrefStore.get(PREFERENCE_KEYS.theme), skin: backupPrefStore.get(PREFERENCE_KEYS.skin) });

/** Nom du fichier : jf-pickleball-sauvegarde-2026-07-12.json */
function backupFilename(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `jf-pickleball-sauvegarde-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

async function exportBackup() {
  const now = new Date();
  const backup = buildBackup(backupDataStore.get, currentPreferences(), { version: APP_VERSION, now });
  const json = JSON.stringify(backup);
  const filename = backupFilename(now);
  const file = new File([json], filename, { type: "application/json" });
  try {
    if (navigator.canShare?.({ files: [file] }) && navigator.share) {
      await navigator.share({ files: [file], title: "Sauvegarde JF Pickleball" });
      showToast("Sauvegarde partagée");
      return;
    }
  } catch (err) {
    if (err?.name === "AbortError") return; // partage annulé
    // Autre échec du partage : on télécharge le fichier à la place.
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  showToast("Sauvegarde téléchargée");
}

async function importBackupFile(file) {
  if (!file) return;
  if (file.size > MAX_BACKUP_BYTES) {
    await alertModal("Fichier trop volumineux pour une sauvegarde JF Pickleball.", { title: "Import impossible", icon: "⚠️" });
    return;
  }
  let parsed;
  try {
    parsed = parseBackup(await file.text());
  } catch (err) {
    await alertModal(err instanceof BackupError ? err.message : "Fichier illisible.", { title: "Import impossible", icon: "⚠️" });
    return;
  }

  const exported = parsed.exportedAt && !Number.isNaN(Date.parse(parsed.exportedAt))
    ? ` du ${new Date(parsed.exportedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}`
    : "";
  const choice = await choiceModal(
    `Sauvegarde${exported}${parsed.version ? ` (version ${parsed.version})` : ""} :\n• ${describeBackup(parsed).join("\n• ")}\n\nFusionner garde les données de cet appareil et y ajoute celles de la sauvegarde. Remplacer efface d'abord tout ce qui est sur cet appareil.`,
    { title: "Importer cette sauvegarde ?", confirmText: "Fusionner", altText: "Remplacer…", icon: "📥" }
  );
  if (!choice) return;
  let mode = "merge";
  if (choice === "alt") {
    const sure = await confirmModal(
      "Toutes les données de cet appareil (session et tournoi en cours, historiques, groupes, préférences) seront remplacées par celles de la sauvegarde. Cette action est irréversible.",
      { title: "Remplacer toutes les données ?", confirmText: "Remplacer", icon: "⚠️" }
    );
    if (!sure) return;
    mode = "replace";
  }

  const local = readBackupData(backupDataStore.get);
  const plan = planImport(local, currentPreferences(), parsed, mode, Date.now());
  try {
    writeImportPlan(plan, backupDataStore, backupPrefStore);
  } catch (err) {
    console.error(err);
    await alertModal("L'enregistrement a échoué (stockage plein ou indisponible). Rien n'a été modifié.", { title: "Import impossible", icon: "⚠️" });
    return;
  }
  // Rechargement pour tout réafficher à partir des données importées. Le
  // stockage est d'abord gelé : la sauvegarde automatique de fermeture de
  // page ne doit pas réécrire l'ancien état par-dessus.
  freezeAppStorage();
  try { sessionStorage.setItem("pb_flash", mode === "replace" ? "Données remplacées par la sauvegarde" : "Sauvegarde fusionnée avec vos données"); } catch { /* sans message */ }
  // Adresse sans #écran : avec le même fragment, le navigateur ne ferait
  // qu'une navigation interne, sans recharger.
  window.location.replace(window.location.pathname);
}

if (typeof document !== "undefined") {
  window.addEventListener("DOMContentLoaded", () => {
    let flash = null;
    try {
      flash = sessionStorage.getItem("pb_flash");
      sessionStorage.removeItem("pb_flash");
    } catch { /* rien */ }
    if (flash) showToast(flash, 4000);

    const exportBtn = document.getElementById("exportDataBtn");
    const importBtn = document.getElementById("importDataBtn");
    const input = document.getElementById("importDataInput");
    exportBtn?.addEventListener("click", () => { exportBackup(); });
    importBtn?.addEventListener("click", () => input?.click());
    input?.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = ""; // le même fichier pourra être rechoisi
      await importBackupFile(file);
    });
  });
}
