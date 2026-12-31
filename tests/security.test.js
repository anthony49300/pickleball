"use strict";
/**
 * Tests de sécurité : validation des états importés (liens de partage,
 * sauvegardes), échappement des gabarits HTML, tables indexées par nom et
 * empreinte de la Content-Security-Policy.
 *
 * Même principe que tests/algorithm.test.js : uniquement les modules natifs
 * de Node, les scripts du site (scripts classiques, sans export) étant
 * chargés dans le realm courant avec vm.runInThisContext. Exécuter avec :
 *
 *   node tests/security.test.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const assert = require("assert");

const ROOT = path.join(__dirname, "..");
function load(rel) {
  const file = path.join(ROOT, rel);
  vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}
// sanitize.js est partagé ; algorithm.js + templates.js forment le mode
// Rotation, engine.js + render.js le mode Tournoi (escapeHtml et ownValue,
// définis à l'identique dans algorithm.js et engine.js, sont simplement
// redéclarés par le second).
load("js/shared/sanitize.js");
load("js/shared/archive.js");
load("js/shared/backup.js");
load("js/shared/paste-clean.js");
load("js/app/algorithm.js");
load("js/app/templates.js");
load("js/tournament/engine.js");
load("js/tournament/render.js");

const {
  sanitizeRotationState, sanitizeTournamentState, sanitizeRotationHistory,
  sanitizeTournamentHistory, sanitizePlayerGroups, toScore, clampFormInt,
  buildMatchCard, buildTournamentMatchCard, wrapHideableMatch, renderBracketTreeLeaf,
  scheduleRotations, writeMatchScore, computePlayerStats, escapeHtml,
  estimateScheduleCost, prepareSharedRotationState,
  rotationStateHasCompleteScore, tournamentStateHasCompleteScore, isSameRotationSession, upsertHistoryEntry,
  sanitizePreferences, readBackupData, buildBackup, parseBackup, planImport, writeImportPlan, describeBackup,
  cleanPastedNames
} = global;
// Classe déclarée par backup.js (une classe n'est pas une propriété de global).
const BackupError = vm.runInThisContext("BackupError");

const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8"));
// Copie JSON « normale » (sans objets sans prototype) pour comparer en profondeur.
const plain = (v) => JSON.parse(JSON.stringify(v));

const PAYLOAD = '"><img src=x onerror=alert(1)>';

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`OK   ${name}`);
    passed++;
  } catch (err) {
    console.log(`FAIL ${name}`);
    console.log(`     ${err.message}`);
    failed++;
  }
}

/** Parcourt tous les objets de score d'un état et vérifie leurs valeurs. */
function assertCleanScores(obj, keys) {
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    for (const [k, v] of Object.entries(node)) {
      if (keys.includes(k) && (typeof v !== "object" || v === null)) {
        assert.ok(v === null || (Number.isInteger(v) && v >= 0 && v <= 99), `score ${k}=${JSON.stringify(v)} invalide`);
      }
      walk(v);
    }
  };
  walk(obj);
}

/**
 * Aucune injection dans un fragment HTML. Un nom hostile est du texte libre :
 * il doit apparaître UNIQUEMENT sous sa forme échappée (&quot;&gt;&lt;img...).
 * Une fois ces occurrences retirées, il ne doit rester ni <img, ni onerror,
 * ni la charge utile brute ("><img... qui fermerait l'attribut en cours).
 */
function assertNoInjection(html) {
  assert.ok(!html.includes(PAYLOAD), "charge utile brute dans la sortie");
  const rest = html.split(escapeHtml(PAYLOAD)).join("");
  assert.ok(!/<img/i.test(rest), "balise <img injectée");
  assert.ok(!/onerror/i.test(rest), "onerror injecté");
  assert.ok(!rest.includes('"><img'), "sortie d'attribut injectée");
}

// ---------------------------------------------------------------------------
// 1. Charges utiles de la revue de sécurité
// ---------------------------------------------------------------------------

test("Rotation : la charge utile du lien ?d= ne laisse aucun score texte", () => {
  const raw = { p: "Antoine\nJulien\nMarc\nSophie", c: 1, r: 3, s: "x", sc: { "0-0": { "1": PAYLOAD, "2": 3 } } };
  const clean = sanitizeRotationState(raw);
  assert.strictEqual(clean.sc["0-0"]["1"], null);
  assert.strictEqual(clean.sc["0-0"]["2"], 3);
  assertCleanScores(clean.sc, ["1", "2"]);
  assert.ok(!JSON.stringify(clean).includes("onerror"));
});

test("Tournoi : la charge utile dans pools[0].scores['0-0'].a est neutralisée", () => {
  const raw = fixture("tournament-state.json");
  raw.tournament.pools[0].scores["0-0"] = { a: PAYLOAD, b: 7 };
  const clean = sanitizeTournamentState(raw);
  assert.strictEqual(clean.tournament.pools[0].scores["0-0"].a, null);
  assert.strictEqual(clean.tournament.pools[0].scores["0-0"].b, 7);
  assertCleanScores(clean.tournament, ["a", "b"]);
  assert.ok(!JSON.stringify(clean).includes("onerror"));
});

test("toScore : seuls les entiers 0-99 survivent", () => {
  assert.strictEqual(toScore(11), 11);
  assert.strictEqual(toScore("12"), 12);
  assert.strictEqual(toScore(150), 99);
  assert.strictEqual(toScore(-5), 0);
  assert.strictEqual(toScore(7.6), 8);
  for (const bad of [PAYLOAD, "abc", NaN, Infinity, {}, [], true, null, undefined, ""]) {
    assert.strictEqual(toScore(bad), null, `toScore(${String(bad)})`);
  }
});

// ---------------------------------------------------------------------------
// 2. États légitimes : aller-retour sans modification
// ---------------------------------------------------------------------------

test("état Rotation réel (fixture) : aller-retour identique", () => {
  const raw = fixture("rotation-state.json");
  const report = {};
  assert.deepStrictEqual(plain(sanitizeRotationState(raw, report)), raw);
  assert.ok(!report.clamped);
});

test("historique Rotation réel (fixture) : aller-retour identique", () => {
  const raw = fixture("rotation-history.json");
  assert.deepStrictEqual(plain(sanitizeRotationHistory(raw)), raw);
});

test("état Tournoi réel avec phase finale (fixture) : aller-retour identique", () => {
  const raw = fixture("tournament-state.json");
  const report = {};
  assert.deepStrictEqual(plain(sanitizeTournamentState(raw, report)), raw);
  assert.ok(!report.clamped);
});

test("historique Tournoi : aller-retour identique", () => {
  const state = fixture("tournament-state.json");
  const raw = [{ id: 1700000000000, tournamentId: state.tournament.tournamentId, date: "15 nov., 19:52", teamsCount: 7, numPools: 2, state }];
  assert.deepStrictEqual(plain(sanitizeTournamentHistory(raw)), raw);
});

test("ancien lien légitime (clé de score positionnelle 'tour-match') : toujours accepté", () => {
  const raw = { p: "A\nB\nC\nD", c: "1", r: "3", s: "abc", sc: { "0-0": { "1": 11, "2": 5 } } };
  assert.deepStrictEqual(plain(sanitizeRotationState(raw)), raw);
});

// ---------------------------------------------------------------------------
// 3. Identifiants, clés inconnues, bornes
// ---------------------------------------------------------------------------

test("identifiants invalides : écartés ou régénérés", () => {
  const t = fixture("tournament-state.json");
  t.tournament.hiddenMatchKeys = ["pool:0:1:0", '"><img src=x>', "x".repeat(65)];
  t.tournament.forfeitedTeamIds = [1, "1", PAYLOAD, -3];
  const clean = sanitizeTournamentState(t);
  assert.deepStrictEqual(clean.tournament.hiddenMatchKeys, ["pool:0:1:0"]);
  assert.deepStrictEqual(clean.tournament.forfeitedTeamIds, [1]);

  const badTeam = fixture("tournament-state.json");
  badTeam.tournament.teams[0].id = PAYLOAD;
  assert.throws(() => sanitizeTournamentState(badTeam), /Tournoi invalide/);

  const badSegment = fixture("tournament-state.json");
  badSegment.tournament.finalPhase.segments[0].id = PAYLOAD;
  assert.throws(() => sanitizeTournamentState(badSegment), /Tournoi invalide/);

  const rot = sanitizeRotationState({ p: "A\nB\nC\nD", sid: PAYLOAD });
  assert.ok(!("sid" in rot), "sid invalide écarté (régénéré au chargement)");

  const groups = sanitizePlayerGroups([{ id: PAYLOAD, name: "Mardi", players: ["A", "B"] }, { id: 5, name: "Jeudi", players: ["C"] }]);
  assert.strictEqual(groups.length, 2);
  assert.ok(Number.isSafeInteger(groups[0].id) && groups[0].id > 0, "id de groupe régénéré");
  assert.strictEqual(groups[1].id, 5);

  const hist = sanitizeRotationHistory([{ id: PAYLOAD, date: "x", seed: "s", playersCount: PAYLOAD, roundsCount: 4, state: { p: "A" } }]);
  assert.ok(Number.isSafeInteger(hist[0].id), "id d'historique régénéré");
  assert.strictEqual(hist[0].playersCount, 0);
});

test("groupes de joueurs : niveaux enregistrés validés (1-5, joueurs du groupe uniquement)", () => {
  const [g] = sanitizePlayerGroups([{ id: 7, name: "Mardi", players: ["Léa", "Marc", "__proto__"], levels: { Léa: 5, Marc: 9, Inconnu: 2, __proto__: 1, "<img>": 4 } }]);
  assert.deepStrictEqual(plain(g.levels), { Léa: 5 });
  const [old] = sanitizePlayerGroups([{ id: 8, name: "Jeudi", players: ["A"] }]);
  assert.ok(!("levels" in old), "ancien groupe sans niveaux : inchangé");
});

test("stockage : le code de l'app passe toujours par appStorage (jamais localStorage directement)", () => {
  // Sinon, en mode démo (js/shared/storage.js), une action écrirait dans les
  // vraies données de l'appareil.
  const offenders = [];
  for (const dir of ["js/app", "js/tournament"]) {
    for (const file of fs.readdirSync(path.join(ROOT, dir))) {
      const lines = fs.readFileSync(path.join(ROOT, dir, file), "utf8").split(/\r?\n/);
      lines.forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, "");
        if (/^\s*\*/.test(code)) return; // commentaire JSDoc
        if (/\blocalStorage\s*\.\s*(getItem|setItem|removeItem|clear)\b/.test(code)) offenders.push(`${dir}/${file}:${i + 1}`);
      });
    }
  }
  assert.deepStrictEqual(offenders, []);
});

test("build APK : @capacitor/cli, core et android déclarés et installés à la même version", () => {
  // Une CLI 9 avec core/android 6 génère un projet Android qui ne se
  // construit pas (voir .github/workflows/build-apk.yml et dependabot.yml).
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const declared = ["cli", "core", "android"].map(n => deps[`@capacitor/${n}`]);
  assert.ok(declared.every(Boolean), `paquets Capacitor manquants : ${JSON.stringify(declared)}`);
  assert.strictEqual(new Set(declared).size, 1, `versions déclarées différentes : ${declared.join(", ")}`);
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8"));
  const installed = ["cli", "core", "android"].map(n => lock.packages[`node_modules/@capacitor/${n}`]?.version);
  assert.strictEqual(new Set(installed).size, 1, `versions du lockfile différentes : ${installed.join(", ")}`);
});

test("manifeste : orientation libre (portrait et paysage, téléphone et tablette)", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.strictEqual(manifest.orientation, "any");
});

// ---------------------------------------------------------------------------
// Archivage automatique dans l'historique (js/shared/archive.js)
// ---------------------------------------------------------------------------

test("archivage : une session n'est rangée qu'avec au moins un score complet", () => {
  assert.strictEqual(rotationStateHasCompleteScore({ sc: {} }), false);
  assert.strictEqual(rotationStateHasCompleteScore({ sc: { "0::A|B|C|D": { teamA: "A|B", 1: 11 } } }), false);
  assert.strictEqual(rotationStateHasCompleteScore({ sc: { "0::A|B|C|D": { teamA: "A|B", 1: 11, 2: 0 } } }), true);
  assert.strictEqual(rotationStateHasCompleteScore({ sc: { "0-0": { 1: 11, 2: 7 } } }), true, "ancienne clé positionnelle");
  assert.strictEqual(rotationStateHasCompleteScore(sanitizeRotationState({ p: "A\nB\nC\nD", s: "x", sc: { "0-0": { 1: 11, 2: 7 } } })), true, "état nettoyé (dictionnaires sans prototype)");
  assert.strictEqual(tournamentStateHasCompleteScore({ tournament: { pools: [{ scores: { "0-0": { a: 11, b: null } } }] } }), false);
  assert.strictEqual(tournamentStateHasCompleteScore({ tournament: { pools: [{ scores: { "0-0": { a: 11, b: 3 } } }] } }), true);
  assert.strictEqual(tournamentStateHasCompleteScore({ tournament: { pools: [{ scores: {} }], finalPhase: { segments: [{ scores: { 0: { a: 4, b: 11 } } }] } } }), true);
  assert.strictEqual(tournamentStateHasCompleteScore({ tournament: null }), false);
});

test("archivage : une session par identifiant, jamais de doublon, 20 entrées au plus", () => {
  const entry = (sid, s) => ({ seed: s, state: { sid, s } });
  let h = [];
  h = upsertHistoryEntry(h, entry("a", "graine"), it => isSameRotationSession(it, { sid: "a", s: "graine" }), 1000);
  h = upsertHistoryEntry(h, entry("b", "graine"), it => isSameRotationSession(it, { sid: "b", s: "graine" }), 2000);
  assert.deepStrictEqual(h.map(it => [it.id, it.state.sid]), [[2000, "b"], [1000, "a"]], "même graine, sessions différentes : deux entrées");
  h = upsertHistoryEntry(h, { ...entry("a", "graine"), date: "maj" }, it => isSameRotationSession(it, { sid: "a", s: "graine" }), 3000);
  assert.deepStrictEqual(h.map(it => [it.id, it.state.sid, it.date]), [[1000, "a", "maj"], [2000, "b", undefined]], "mise à jour en tête, identifiant conservé");
  // Ancienne entrée sans identifiant de session : reconnue à sa graine.
  const legacy = [{ id: 5, seed: "vieille", state: { s: "vieille" } }];
  assert.strictEqual(upsertHistoryEntry(legacy, entry(null, "vieille"), it => isSameRotationSession(it, { sid: null, s: "vieille" }), 9).length, 1);
  assert.strictEqual(isSameRotationSession({ seed: "vieille", state: { s: "vieille" } }, { sid: "neuf", s: "vieille" }), false);
  // Identifiant déjà pris : décalé ; limite de 20 entrées.
  let many = [];
  for (let i = 0; i < 25; i++) many = upsertHistoryEntry(many, entry(`s${i}`, "g"), it => isSameRotationSession(it, { sid: `s${i}`, s: "g" }), 7);
  assert.strictEqual(many.length, 20);
  assert.strictEqual(new Set(many.map(it => it.id)).size, 20);
  assert.strictEqual(many[0].state.sid, "s24");
});

// ---------------------------------------------------------------------------
// Sauvegarde et restauration (js/shared/backup.js)
// ---------------------------------------------------------------------------

/** Stockage en mémoire (clé -> texte) ; `failOnWrite` : n° de l'écriture qui échoue. */
function memoryStore(initial = {}, failOnWrite = 0) {
  const map = new Map(Object.entries(initial));
  let writes = 0;
  const maybeFail = () => { if (failOnWrite && ++writes === failOnWrite) throw new Error("QuotaExceededError"); };
  return {
    map,
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => { maybeFail(); map.set(k, String(v)); },
    remove: (k) => { maybeFail(); map.delete(k); }
  };
}

function deviceWithData() {
  const history = fixture("rotation-history.json");
  return memoryStore({
    pb_autosave: JSON.stringify(fixture("rotation-state.json")),
    pb_history: JSON.stringify(history),
    pb_player_groups: JSON.stringify([{ id: 1, name: "Mardi", players: ["Alice", "Bruno"], levels: { Alice: 4 } }]),
    pb_pair_memory: JSON.stringify([{ sid: "s-1", at: 1000, t: { "Alice|Bruno": 1 }, o: {} }]),
    pb_tournament_autosave: JSON.stringify(fixture("tournament-state.json")),
    pb_tournament_history: JSON.stringify([{ id: 7, tournamentId: 70, date: "1 mai", teamsCount: 8, numPools: 2, state: fixture("tournament-state.json") }])
  });
}

test("préférences : seules les valeurs connues sont gardées", () => {
  assert.deepStrictEqual(plain(sanitizePreferences({ theme: "violet", skin: "score", extra: PAYLOAD })), { skin: "score" });
  assert.deepStrictEqual(plain(sanitizePreferences({ theme: "light" })), { theme: "light" });
  assert.deepStrictEqual(plain(sanitizePreferences(PAYLOAD)), {});
});

test("sauvegarde : aller-retour export puis import (remplacer) identique", () => {
  const device = deviceWithData();
  const backup = buildBackup(device.get, { theme: "light", skin: "plein-air" }, { version: "2.1.0", now: new Date("2026-07-12T10:00:00Z") });
  assert.strictEqual(backup.app, "jf-pickleball");
  assert.strictEqual(backup.format, 1);
  const parsed = parseBackup(JSON.stringify(backup));
  assert.strictEqual(parsed.ignored, 0);
  const target = memoryStore({ pb_autosave: "{\"p\":\"Autre\"}", pb_history: "[]" });
  const prefs = memoryStore({ pb_theme: "dark" });
  writeImportPlan(planImport(readBackupData(target.get), {}, parsed, "replace", 1), target, prefs);
  assert.deepStrictEqual(plain(readBackupData(target.get)), plain(readBackupData(device.get)));
  assert.strictEqual(prefs.get("pb_theme"), "light");
  assert.strictEqual(prefs.get("pb_skin"), "plein-air");
  assert.ok(describeBackup(parsed).some(line => line.startsWith("Historique des sessions")));
});

test("sauvegarde : fichiers refusés (pas JSON, autre app, version future, trop gros, partie illisible)", () => {
  const ok = { app: "jf-pickleball", format: 1, data: {} };
  const rejects = (text, re) => assert.throws(() => parseBackup(text), err => err instanceof BackupError && re.test(err.message));
  rejects("pas du json", /pas une sauvegarde/);
  rejects(JSON.stringify({ ...ok, app: "autre" }), /pas une sauvegarde/);
  rejects(JSON.stringify({ ...ok, format: 2 }), /version plus récente/);
  rejects(" ".repeat(5 * 1024 * 1024 + 1), /trop volumineux/);
  rejects(JSON.stringify({ ...ok, data: { rotation: "texte" } }), /session en cours illisible/);
  rejects(JSON.stringify({ ...ok, data: { tournament: [1] } }), /tournoi en cours illisible/);
  // Contenu hostile : nettoyé comme un lien de partage.
  const parsed = parseBackup(JSON.stringify({ ...ok, data: { rotation: { p: "A\nB", sc: { "0-0": { 1: PAYLOAD, 2: 3 } }, evil: PAYLOAD }, rotationHistory: [PAYLOAD, { state: 3 }] }, preferences: { skin: PAYLOAD } }));
  assert.strictEqual(parsed.data.rotation.sc["0-0"]["1"], null);
  assert.strictEqual(parsed.data.rotation.evil, undefined);
  assert.strictEqual(parsed.data.rotationHistory.length, 0);
  assert.strictEqual(parsed.ignored, 2);
  assert.deepStrictEqual(plain(parsed.preferences), {});
});

test("sauvegarde : fusionner garde l'appareil et ajoute le reste, sans doublon", () => {
  const scored = (sid, p) => ({ p, c: 1, r: 2, s: `g-${sid}`, sid, sc: { "0-0": { 1: 11, 2: 4 } } });
  const entry = (id, sid) => ({ id, date: "x", seed: `g-${sid}`, playersCount: 4, roundsCount: 2, state: scored(sid, "A\nB\nC\nD") });
  const local = memoryStore({
    pb_autosave: JSON.stringify(scored("local", "Alice\nBruno\nChloé\nDavid")),
    pb_history: JSON.stringify([entry(10, "a")]),
    pb_player_groups: JSON.stringify([{ id: 1, name: "Mardi", players: ["Alice"] }])
  });
  const incoming = parseBackup(JSON.stringify({
    app: "jf-pickleball", format: 1,
    data: {
      rotation: scored("distant", "Emma\nFarid\nGaëlle\nHugo"),
      rotationHistory: [entry(20, "b"), entry(5, "a")],
      groups: [{ id: 1, name: "mardi ", players: ["Zoé"] }, { id: 2, name: "Jeudi", players: ["Yann"] }]
    },
    preferences: { theme: "light", skin: "score" }
  }));
  const prefs = memoryStore({ pb_skin: "nuit" });
  const plan = planImport(readBackupData(local.get), { skin: "nuit" }, incoming, "merge", 99);
  writeImportPlan(plan, local, prefs);
  const after = readBackupData(local.get);
  assert.ok(after.rotation.p.includes("Alice"), "session en cours de l'appareil gardée");
  assert.deepStrictEqual(after.rotationHistory.map(it => it.state.sid), ["distant", "b", "a"], "pas de doublon, session importée rangée (la plus récente)");
  assert.deepStrictEqual(after.groups.map(g => g.name), ["Mardi", "Jeudi"], "groupe de même nom gardé tel quel");
  assert.strictEqual(prefs.get("pb_skin"), "nuit", "préférence de l'appareil gardée");
  assert.strictEqual(prefs.get("pb_theme"), "light", "préférence absente reprise");
});

test("sauvegarde : un import qui échoue en cours d'écriture ne change rien", () => {
  const device = deviceWithData();
  const before = new Map(device.map);
  const failing = memoryStore(Object.fromEntries(before), 3);
  const prefs = memoryStore({ pb_theme: "dark" });
  const parsed = parseBackup(JSON.stringify({ app: "jf-pickleball", format: 1, data: { rotation: { p: "Zoé\nYann" } }, preferences: { theme: "light" } }));
  assert.throws(() => writeImportPlan(planImport(readBackupData(failing.get), {}, parsed, "replace", 1), failing, prefs), /Quota/);
  assert.deepStrictEqual(failing.map, before);
  assert.strictEqual(prefs.get("pb_theme"), "dark");
});

// ---------------------------------------------------------------------------
// Listes collées depuis WhatsApp (js/shared/paste-clean.js)
// ---------------------------------------------------------------------------

test("liste collée : numéros, puces, émojis et question retirés", () => {
  const text = [
    "Qui vient samedi ?",
    "1. Jean-Marc",
    "2) Léa 2 👍",
    "- O'Brien ✅",
    "• Zoé",
    "3 - Paul 🎾🎾",
    "4️⃣ Max",
    "✅ Sam 👍🏽",
    "Ana 👨‍👩‍👧",
    "",
    "Liste du samedi :"
  ].join("\n");
  const r = cleanPastedNames(text);
  assert.deepStrictEqual(r.names, ["Jean-Marc", "Léa 2", "O'Brien", "Zoé", "Paul", "Max", "Sam", "Ana"]);
  assert.strictEqual(r.changed, true);
});

test("liste collée : messages copiés « [date heure] Nom: message », on garde le nom", () => {
  const text = [
    "[12/07/2026 18:30] Jean-Marc: Qui vient samedi ?",
    "[12/07/2026, 18:31:05] Léa 2: moi 👍",
    "12/07/2026 18:32 - O'Brien: présent",
    "[7/12/26 6:33 PM] Zoé: +1"
  ].join("\r\n");
  assert.deepStrictEqual(cleanPastedNames(text).names, ["Jean-Marc", "Léa 2", "O'Brien", "Zoé"]);
});

test("liste collée : des noms déjà propres ne sont jamais modifiés", () => {
  for (const text of ["Jean-Marc\nLéa 2\nO'Brien", "Jean-Marc, Léa 2, O'Brien", "Marie-Ève", "Léa 2", "Anne (prof)", "D'Artagnan"]) {
    const r = cleanPastedNames(text);
    assert.strictEqual(r.changed, false, text);
    assert.deepStrictEqual(r.names, text.split(/[\n,]/).map(s => s.trim()), text);
  }
});

test("tours lancés (st) : index 0-49 entiers, sans doublon, triés ; autre chose écarté", () => {
  const clean = sanitizeRotationState({ p: "A", st: [3, 1, 1, "2", -1, 50, 2.5, PAYLOAD, 0] });
  assert.deepStrictEqual(clean.st, [0, 1, 3]);
  assert.deepStrictEqual(sanitizeRotationState({ p: "A", st: PAYLOAD }).st, []);
  assert.ok(!("st" in sanitizeRotationState({ p: "A" })), "ancienne session : pas de clé ajoutée");
});

test("clés inconnues retirées (racine et tournoi)", () => {
  // JSON.parse crée une vraie clé "__proto__" (comme un lien de partage forgé).
  const rot = sanitizeRotationState(JSON.parse('{"p":"A","evil":"x","__proto__":{"polluted":true}}'));
  assert.deepStrictEqual(Object.keys(rot), ["p"]);
  assert.strictEqual({}.polluted, undefined);

  const t = fixture("tournament-state.json");
  t.evil = 1;
  t.tournament.evil = 2;
  t.tournament.pools[0].evil = 3;
  const clean = sanitizeTournamentState(t);
  assert.ok(!("evil" in clean) && !("evil" in clean.tournament) && !("evil" in clean.tournament.pools[0]));
});

test("nombres ramenés aux bornes des champs (r: 2000, c: 10_000, 500 joueurs)", () => {
  const players = Array.from({ length: 500 }, (_, i) => `Joueur ${i}`).join("\n");
  const report = {};
  const clean = sanitizeRotationState({ p: players, c: 10_000, r: 2000, bw: 1e9, pk: -4, wt: "999", lv: { A: 9, B: 0, C: 4 }, pr: { A: { start: -5, end: 900 } } }, report);
  assert.strictEqual(clean.c, 10);
  assert.strictEqual(clean.r, 50);
  assert.strictEqual(clean.bw, 500);
  assert.strictEqual(clean.pk, 4);
  assert.strictEqual(clean.wt, "20");
  assert.strictEqual(clean.p.split("\n").length, 60);
  assert.deepStrictEqual(plain(clean.lv), { C: 4 });
  assert.deepStrictEqual(plain(clean.pr), { A: { start: 1, end: 50 } });
  assert.ok(report.clamped);

  const tReport = {};
  const t = sanitizeTournamentState({
    teamsText: Array.from({ length: 200 }, (_, i) => `A${i} & B${i}`).join("\n"),
    numPools: 999, qualifiersPerPool: 50, numCourts: 1e9
  }, tReport);
  assert.strictEqual(t.numPools, 16);
  assert.strictEqual(t.qualifiersPerPool, 8);
  assert.strictEqual(t.numCourts, 16);
  assert.strictEqual(t.teamsText.split("\n").length, 64);
  assert.ok(tReport.clamped);

  assert.deepStrictEqual(clampFormInt("2000", 1, 50, 1), { value: 50, clamped: true });
  assert.deepStrictEqual(clampFormInt("abc", 1, 50, 8), { value: 8, clamped: false });
});

test("état structurellement invalide : exception", () => {
  for (const bad of [null, 42, "texte", [], undefined]) {
    assert.throws(() => sanitizeRotationState(bad));
    assert.throws(() => sanitizeTournamentState(bad));
  }
  assert.throws(() => sanitizeTournamentState({ tournament: { teams: "x", pools: [] } }), /Tournoi invalide/);
});

test("planning enregistré (pl) : conservé à l'identique, écarté en entier s'il est incohérent", () => {
  const players = ["Antoine", "Julien", "Marc", "Sophie", "Claire", "Thomas"];
  const res = scheduleRotations([...players], 2, 4, "plan", { wT: 5, wO: 2, wP: 1, beamWidth: 20, partnerK: 6, squareRepeats: true, avoidB2B: true }, {});
  const pl = { r: res.rounds, b: res.benches };
  const base = { p: players.join("\n"), c: 2, r: 4, s: "plan" };
  assert.deepStrictEqual(plain(sanitizeRotationState({ ...base, pl })).pl, plain(pl));

  const broken = (mutate) => { const copy = plain(pl); mutate(copy); return sanitizeRotationState({ ...base, pl: copy }).pl; };
  assert.strictEqual(broken(c => { c.r[0][0][0][0] = c.r[0][0][1][0]; }), undefined, "joueur deux fois dans un tour");
  assert.strictEqual(broken(c => { c.r[1][0][0][0] = PAYLOAD + "x".repeat(60); }), undefined, "nom trop long");
  assert.strictEqual(broken(c => { c.r[0][0][0] = "Antoine"; }), undefined, "équipe qui n'est pas une liste");
  assert.strictEqual(broken(c => { c.b.pop(); }), undefined, "pauses et tours désalignés");
  assert.strictEqual(broken(c => { c.r = Array(51).fill(c.r[0]); c.b = Array(51).fill(c.b[0]); }), undefined, "plus de 50 tours");
});

// ---------------------------------------------------------------------------
// 4. Gabarits HTML : aucune injection, quelles que soient les valeurs
// ---------------------------------------------------------------------------

test("buildMatchCard (Rotation) : noms, terrain et scores hostiles", () => {
  const html = buildMatchCard([[PAYLOAD, "B"], ["C", "<script>x</script>"]], 0, 1, PAYLOAD, { 1: PAYLOAD, 2: '7" autofocus onfocus="x' });
  assertNoInjection(html);
  assert.ok(!html.includes("<script"));
  assert.ok(!html.includes("autofocus") && !html.includes("onfocus"), "score hostile injecté dans l'attribut value");
  assert.ok(html.includes('value=""'), "score hostile affiché vide");
});

test("buildTournamentMatchCard : noms, terrain et scores hostiles", () => {
  const html = buildTournamentMatchCard({
    courtLabel: escapeHtml(PAYLOAD), nameA: PAYLOAD, nameB: "B", scoreA: PAYLOAD, scoreB: 11,
    inputClass: "score-input", dataAttrs: 'data-pool="0"'
  });
  assertNoInjection(html);
  assert.ok(html.includes('value="11"') && html.includes('value=""'));
});

test("wrapHideableMatch / renderBracketTreeLeaf : clé et rang hostiles", () => {
  assertNoInjection(wrapHideableMatch(PAYLOAD, `${escapeHtml(PAYLOAD)} vs B`, "<p>contenu</p>", new Set()));
  assertNoInjection(renderBracketTreeLeaf({ rankStart: PAYLOAD, team: { name: PAYLOAD } }));
});

// ---------------------------------------------------------------------------
// 5. Tables indexées par nom de joueur
// ---------------------------------------------------------------------------

test("classement : __proto__, constructor, toString et hasOwnProperty ont chacun leur ligne", () => {
  const players = ["__proto__", "constructor", "toString", "hasOwnProperty", "Alice", "Bob", "Chloé", "David"];
  const result = scheduleRotations([...players], 2, 4, "seed-proto", { wT: 10, wO: 3, wP: 1, beamWidth: 24, partnerK: 6, squareRepeats: true, avoidB2B: true }, {});
  const scores = Object.create(null);
  result.rounds.forEach((matches, r) => matches.forEach(match => {
    writeMatchScore(scores, r, match, "1", 11);
    writeMatchScore(scores, r, match, "2", 6);
  }));
  const { sortedPlayers } = computePlayerStats(players, result.rounds, scores);
  assert.strictEqual(sortedPlayers.length, players.length);
  assert.deepStrictEqual(sortedPlayers.map(p => p.name).sort(), [...players].sort());
  assert.ok(sortedPlayers.every(p => p.m === 4), "chaque joueur a ses 4 matchs comptés");
});

test("niveaux et présences : un joueur nommé comme une propriété d'Object.prototype n'hérite de rien", () => {
  const clean = sanitizeRotationState({ p: "constructor\ntoString", lv: { constructor: 5 }, pr: { toString: { start: 2, end: 3 } } });
  assert.strictEqual(clean.lv.constructor, 5);
  assert.strictEqual(clean.lv.toString, undefined);
  assert.deepStrictEqual(clean.pr.toString, { start: 2, end: 3 });
  assert.strictEqual(clean.pr.constructor, undefined);
});

// ---------------------------------------------------------------------------
// 6. Coût de génération et liens partagés (déni de service)
// ---------------------------------------------------------------------------

// Budget de SCHEDULE_COST_BUDGET_MS (constante de sanitize.js, non exposée
// sur global) : 2 s estimées sur un PC de bureau.
const BUDGET_MS = 2000;
const names = (n) => Array.from({ length: n }, (_, i) => `Joueur ${i + 1}`).join("\n");

test("estimateScheduleCost : petit planning sous le budget, 40 joueurs / 10 terrains / 50 tours très au-dessus", () => {
  assert.ok(estimateScheduleCost(10, 2, 8, 80, 10) < BUDGET_MS / 10);
  assert.ok(estimateScheduleCost(40, 10, 50, 80, 10) > 20 * BUDGET_MS);
  assert.ok(estimateScheduleCost(40, 10, 50, 500, 30) > estimateScheduleCost(40, 10, 50, 80, 10), "croît avec la largeur du faisceau");
  assert.strictEqual(estimateScheduleCost(3, 2, 8), 0, "moins de 4 joueurs : rien à calculer");
});

test("lien 40 joueurs / 10 terrains / 50 tours avec bw: 500 : pas de génération automatique", () => {
  const { state, autoGenerate, cost } = prepareSharedRotationState({ p: names(40), c: 10, r: 50, s: "x", bw: 500, pk: 30 });
  assert.strictEqual(autoGenerate, false);
  assert.ok(cost > BUDGET_MS);
  assert.strictEqual(state.c, 10);
  assert.strictEqual(state.r, 50);
});

test("lien partagé : les réglages du mode expert du lien sont ignorés", () => {
  const link = { p: names(12), c: 3, r: 6, s: "x", wt: 20, wo: 20, wp: 10, wbal: 20, bw: 500, pk: 30, sq: false };
  const expert = ["wt", "wo", "wp", "wbal", "bw", "pk", "sq"];

  // Sans sauvegarde sur l'appareil : réglages par défaut de la page.
  const fresh = prepareSharedRotationState(link).state;
  for (const k of expert) assert.ok(!(k in fresh), `${k} du lien ignoré`);

  // Avec une sauvegarde : ceux de l'appareil.
  const recipient = { p: "A", wt: "7", wo: "1", wp: "0.5", wbal: "4", bw: "120", pk: "12", sq: true };
  const mine = prepareSharedRotationState(link, recipient).state;
  for (const k of expert) assert.deepStrictEqual(mine[k], recipient[k], `${k} de l'appareil conservé`);
  assert.strictEqual(mine.p, link.p, "les joueurs viennent bien du lien");
  assert.strictEqual(mine.c, 3);
  assert.strictEqual(mine.r, 6);
});

test("lien normal (10 joueurs, 2 terrains, 8 tours) : génération automatique, rapide en vrai", () => {
  const { state, autoGenerate } = prepareSharedRotationState({ p: names(10), c: 2, r: 8, s: "x" });
  assert.strictEqual(autoGenerate, true);
  const t0 = Date.now();
  scheduleRotations(state.p.split("\n"), 2, 8, "x", { wT: 5, wO: 2, wP: 1, wBalance: 3, beamWidth: 80, partnerK: 10, squareRepeats: true, avoidB2B: true }, {});
  assert.ok(Date.now() - t0 < BUDGET_MS, "la génération réelle tient dans le budget");
});

// ---------------------------------------------------------------------------
// 7. Content-Security-Policy
// ---------------------------------------------------------------------------

for (const page of ["index.html", "tournoi.html"]) {
  test(`${page} : CSP en tête de <head> et empreinte du script en ligne à jour`, () => {
    // Le navigateur hache le script après normalisation des fins de ligne
    // (CRLF -> LF), quelle que soit la façon dont le fichier est stocké.
    const html = fs.readFileSync(path.join(ROOT, page), "utf8").replace(/\r\n?/g, "\n");
    assert.ok(/<head>\s*<meta http-equiv="Content-Security-Policy"/.test(html), "la CSP doit être le premier enfant de <head>");
    const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
    assert.strictEqual(inline.length, 1, "un seul script en ligne attendu (le script anti-flash)");
    const hash = crypto.createHash("sha256").update(inline[0], "utf8").digest("base64");
    assert.ok(csp.includes(`'sha256-${hash}'`), `CSP périmée : remplacez l'empreinte par 'sha256-${hash}'`);
    for (const directive of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'"]) {
      assert.ok(csp.includes(directive), `directive manquante : ${directive}`);
    }
  });
}

// ---------------------------------------------------------------------------

console.log(`\n${passed} test(s) réussi(s), ${failed} échoué(s).`);
process.exitCode = failed > 0 ? 1 : 0;
