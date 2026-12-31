"use strict";
/**
 * Tests unitaires du moteur de rotation (js/app/algorithm.js).
 *
 * Aucune dépendance externe (pas de Jest/Vitest) : uniquement les modules
 * natifs de Node (assert, vm, fs). Exécuter avec :
 *
 *   node tests/algorithm.test.js
 *
 * js/app/algorithm.js est un script classique de navigateur (pas de module,
 * pas d'export) — voir la note en tête de ce fichier pour l'explication
 * (compatibilité file://). On le charge donc ici dans un contexte `vm` Node
 * isolé pour récupérer ses fonctions, sans y toucher ni changer son
 * fonctionnement dans le navigateur.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

// Important : vm.runInThisContext (et non vm.createContext + vm.runInContext)
// exécute le script dans le MÊME realm V8 que ce fichier de test. Avec un
// contexte séparé, les tableaux/objets créés par algorithm.js appartiennent à
// un autre realm (Array/Object différents bien qu'identiques structurellement) :
// assert.deepStrictEqual les considère alors comme non égaux ("Values have
// same structure but are not reference-equal"), même quand les valeurs sont
// réellement identiques — voir le test "6 joueurs / 2 terrains" plus bas, dont
// le contournement (assert.strictEqual par valeur plutôt que deepStrictEqual
// sur le tableau) n'est donc plus strictement nécessaire, mais reste correct.
// algorithm.js ne déclare que des fonctions au niveau racine (aucun const/let
// global) : elles s'attachent normalement à `global`.
const algoPath = path.join(__dirname, "..", "js", "app", "algorithm.js");
const code = fs.readFileSync(algoPath, "utf8");
vm.runInThisContext(code, { filename: algoPath });
const { scheduleRotations, matchScoreKey, readMatchScore, writeMatchScore, getFrozenRounds, bestSplitForFour, levelGapPenalty, countSessionPairs, buildPriorCounts, adaptPresenceToRounds,
  scheduleDynamicFormat, getDynamicFrozenRounds, compareMexicanoStanding, mexicanoGroupOrder, computePlayerStats } = global;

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

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => `P${i + 1}`);
}

// Options par défaut alignées sur celles proposées dans le formulaire (index.html).
const DEFAULT_OPTIONS = {
  wT: 10, wO: 3, wP: 1,
  beamWidth: 24, partnerK: 6,
  squareRepeats: true, avoidB2B: true
};

function noPresence() { return {}; }

// ---------------------------------------------------------------------------

test("lève une erreur avec moins de 4 joueurs", () => {
  assert.throws(() => {
    scheduleRotations(["A", "B", "C"], 1, 3, "seed", DEFAULT_OPTIONS, noPresence());
  });
});

test("chaque joueur n'apparaît qu'une seule fois par tour (aucun doublon sur les terrains)", () => {
  const players = makePlayers(12);
  const result = scheduleRotations(players, 3, 6, "seed-1", DEFAULT_OPTIONS, noPresence());

  result.rounds.forEach((matches, rIdx) => {
    const seen = new Set();
    for (const [t1, t2] of matches) {
      for (const p of [...t1, ...t2]) {
        assert.ok(!seen.has(p), `Le joueur ${p} apparaît deux fois au tour ${rIdx + 1}`);
        seen.add(p);
      }
    }
  });
});

test("chaque joueur est soit sur un terrain, soit sur le banc, jamais les deux ni aucun", () => {
  const players = makePlayers(10);
  const result = scheduleRotations(players, 2, 5, "seed-2", DEFAULT_OPTIONS, noPresence());

  result.rounds.forEach((matches, rIdx) => {
    const playing = new Set();
    for (const [t1, t2] of matches) for (const p of [...t1, ...t2]) playing.add(p);
    const benched = new Set(result.benches[rIdx]);

    for (const p of players) {
      const isPlaying = playing.has(p);
      const isBenched = benched.has(p);
      assert.ok(
        isPlaying !== isBenched,
        `${p} doit être soit sur un terrain, soit sur le banc au tour ${rIdx + 1} (pas les deux, pas aucun)`
      );
    }
  });
});

test("ne dépasse jamais le nombre de terrains disponibles", () => {
  const players = makePlayers(20);
  const result = scheduleRotations(players, 3, 4, "seed-3", DEFAULT_OPTIONS, noPresence());
  result.rounds.forEach((matches, rIdx) => {
    assert.ok(matches.length <= 3, `Tour ${rIdx + 1} a ${matches.length} matchs pour seulement 3 terrains`);
  });
});

test("le même seed reproduit exactement le même planning (déterminisme)", () => {
  const players = makePlayers(9);
  const r1 = scheduleRotations([...players], 2, 5, "seed-repro", DEFAULT_OPTIONS, noPresence());
  const r2 = scheduleRotations([...players], 2, 5, "seed-repro", DEFAULT_OPTIONS, noPresence());
  assert.strictEqual(JSON.stringify(r1.rounds), JSON.stringify(r2.rounds));
});

test("respecte les fenêtres de présence (un joueur absent ne joue pas sur ce tour)", () => {
  const players = makePlayers(8);
  const presence = { P1: { start: 3, end: 8 } }; // P1 absent des tours 1 et 2
  const result = scheduleRotations(players, 2, 4, "seed-presence", DEFAULT_OPTIONS, presence);

  for (let r = 0; r < 2; r++) {
    const playing = new Set();
    for (const [t1, t2] of result.rounds[r]) for (const p of [...t1, ...t2]) playing.add(p);
    assert.ok(!playing.has("P1"), `P1 ne devrait pas jouer au tour ${r + 1} (absent)`);
    assert.ok(result.absents[r].includes("P1"), `P1 devrait être listé comme absent au tour ${r + 1}`);
  }
});

test("cas spécial 6 joueurs / 2 terrains : 1 double + 1 simple, personne au banc", () => {
  const players = makePlayers(6);
  const result = scheduleRotations(players, 2, 3, "seed-six", DEFAULT_OPTIONS, noPresence());

  result.rounds.forEach((matches, rIdx) => {
    assert.strictEqual(matches.length, 2, `Tour ${rIdx + 1} devrait avoir 2 matchs (1 double + 1 simple)`);

    const sizes = matches.map(([t1, t2]) => t1.length + t2.length).sort((a, b) => a - b);
    const detail = `reçu ${JSON.stringify(sizes)} (tour ${rIdx + 1})`;
    assert.strictEqual(sizes.length, 2, `Devrait y avoir exactement 2 tailles de match, ${detail}`);
    assert.strictEqual(sizes[0], 2, `Devrait y avoir un simple (2 joueurs), ${detail}`);
    assert.strictEqual(sizes[1], 4, `Devrait y avoir un double (4 joueurs), ${detail}`);

    assert.strictEqual(result.benches[rIdx].length, 0, `Tour ${rIdx + 1} ne devrait avoir personne au banc`);
  });
});

test("répartition raisonnablement équitable des passages au banc sur une longue session", () => {
  // 10 joueurs, 2 terrains -> 8 joueurs actifs par tour -> 2 au banc par tour.
  // Sur 20 tours (40 passages au banc au total, 4 en moyenne par joueur), l'écart
  // entre le plus et le moins banni ne devrait pas s'envoler. Seuil volontairement
  // large (pas une preuve d'optimalité, juste un garde-fou contre une régression
  // qui casserait complètement la logique de rotation du banc).
  const players = makePlayers(10);
  const result = scheduleRotations(players, 2, 20, "seed-fair", DEFAULT_OPTIONS, noPresence());

  const benchCounts = new Map(players.map(p => [p, 0]));
  result.benches.forEach(benched => {
    benched.forEach(p => benchCounts.set(p, (benchCounts.get(p) ?? 0) + 1));
  });

  const counts = [...benchCounts.values()];
  const spread = Math.max(...counts) - Math.min(...counts);
  assert.ok(
    spread <= 4,
    `Écart de passages au banc trop grand : ${spread} (détail: ${JSON.stringify([...benchCounts])})`
  );
});

// ---------------------------------------------------------------------------
// CLÉ DE SCORE PAR COMPOSITION (matchScoreKey / readMatchScore / writeMatchScore)
// ---------------------------------------------------------------------------

test("writeMatchScore puis readMatchScore retrouvent le score par composition du match", () => {
  const scores = {};
  const match = [["Antoine", "Marc"], ["Hugo", "Lucas"]];

  writeMatchScore(scores, 0, match, "1", 11);
  writeMatchScore(scores, 0, match, "2", 3);

  const sc = readMatchScore(scores, 0, 0, match);
  assert.strictEqual(sc["1"], 11);
  assert.strictEqual(sc["2"], 3);
});

test("readMatchScore n'attribue jamais un score à la mauvaise affiche (repro de la revue : reshuffle après un score)", () => {
  // Reproduit exactement le scénario signalé : Antoine & Marc battent Hugo &
  // Lucas 11-3 au tour 1, puis une régénération change les affiches du tour 1
  // ("Hugo & Marc contre Lucas & Zoé"). Avec l'ancienne clé positionnelle
  // "0-0", ce nouveau match aurait hérité du score 11-3, créditant Hugo à tort.
  const scores = {};
  const originalMatch = [["Antoine", "Marc"], ["Hugo", "Lucas"]];
  writeMatchScore(scores, 0, originalMatch, "1", 11);
  writeMatchScore(scores, 0, originalMatch, "2", 3);

  const reshuffledMatch = [["Hugo", "Marc"], ["Lucas", "Zoe"]];
  const sc = readMatchScore(scores, 0, 0, reshuffledMatch);
  assert.strictEqual(sc, null, "Une affiche totalement différente ne doit récupérer aucun score");
});

test("readMatchScore renvoie le score en miroir si team1/team2 sont inversées à la même composition", () => {
  const scores = {};
  const match = [["Antoine", "Marc"], ["Hugo", "Lucas"]];
  writeMatchScore(scores, 0, match, "1", 11);
  writeMatchScore(scores, 0, match, "2", 3);

  const swapped = [["Hugo", "Lucas"], ["Antoine", "Marc"]];
  const sc = readMatchScore(scores, 0, 0, swapped);
  assert.strictEqual(sc["1"], 3);
  assert.strictEqual(sc["2"], 11);
});

test("readMatchScore se replie sur l'ancienne clé positionnelle si aucune clé composite n'existe (compatibilité)", () => {
  const scores = { "0-0": { "1": 11, "2": 3 } };
  const match = [["Antoine", "Marc"], ["Hugo", "Lucas"]];
  const sc = readMatchScore(scores, 0, 0, match);
  assert.strictEqual(sc["1"], 11);
  assert.strictEqual(sc["2"], 3);
});

test("matchScoreKey ignore l'ordre des joueurs au sein d'une équipe et l'ordre des équipes", () => {
  const m1 = [["Antoine", "Marc"], ["Hugo", "Lucas"]];
  const m2 = [["Marc", "Antoine"], ["Lucas", "Hugo"]];
  assert.strictEqual(matchScoreKey(0, m1), matchScoreKey(0, m2));
});

// ---------------------------------------------------------------------------
// GEL DES TOURS DÉJÀ NOTÉS (getFrozenRounds / scheduleRotations)
// ---------------------------------------------------------------------------

test("getFrozenRounds ne gèle rien tant qu'aucun score n'est saisi", () => {
  const players = makePlayers(8);
  const result = scheduleRotations(players, 2, 4, "seed-freeze-1", DEFAULT_OPTIONS, noPresence());
  const frozen = getFrozenRounds(result, {});
  assert.deepStrictEqual(frozen, []);
});

test("getFrozenRounds gèle tous les tours jusqu'au dernier tour noté (inclus)", () => {
  const players = makePlayers(8);
  const result = scheduleRotations(players, 2, 4, "seed-freeze-2", DEFAULT_OPTIONS, noPresence());

  const scores = {};
  // Un seul match noté, au tour 2 (index 1) : les tours 0 et 1 doivent être
  // gelés, les tours 2 et 3 (jamais notés) doivent rester libres.
  writeMatchScore(scores, 1, result.rounds[1][0], "1", 11);
  writeMatchScore(scores, 1, result.rounds[1][0], "2", 5);

  const frozen = getFrozenRounds(result, scores);
  assert.strictEqual(frozen.length, 2);
  assert.deepStrictEqual(frozen[0].matches, result.rounds[0]);
  assert.deepStrictEqual(frozen[1].matches, result.rounds[1]);
});

test("scheduleRotations rejoue à l'identique les tours gelés même si la liste de joueurs change (repro de la revue : arrivée tardive)", () => {
  // Reproduit le scénario signalé : les tours 1 à 3 sont joués et notés, puis
  // un joueur arrive en cours de session (présence à partir du tour 4). Sans
  // gel, la seed rejoue une toute autre séquence dès le tour 1 pour TOUS les
  // tours dès que la liste de joueurs change (shuffleInPlace est le tout
  // premier tirage RNG de la fonction).
  const players = makePlayers(8);
  const seed = "seed-latecomer";

  const before = scheduleRotations(players, 2, 3, seed, DEFAULT_OPTIONS, noPresence());

  // Score saisi sur chaque match de chaque tour joué (les 3 tours existants).
  const scores = {};
  before.rounds.forEach((matches, rIdx) => {
    matches.forEach(match => {
      writeMatchScore(scores, rIdx, match, "1", 11);
      writeMatchScore(scores, rIdx, match, "2", 7);
    });
  });
  const frozenRounds = getFrozenRounds(before, scores);
  assert.strictEqual(frozenRounds.length, 3);

  // Arrivée tardive : Zoé rejoint à partir du tour 4 (absente des 3 premiers,
  // déjà notés). Sans presenceMap, elle n'aurait de toute façon pas pu jouer
  // sur les 3 premiers tours puisqu'ils sont gelés.
  const playersWithLatecomer = [...players, "Zoe"];
  const presence = { Zoe: { start: 4, end: 4 } };

  const after = scheduleRotations(playersWithLatecomer, 2, 4, seed, DEFAULT_OPTIONS, presence, frozenRounds);

  assert.deepStrictEqual(after.rounds[0], before.rounds[0], "Le tour 1 (déjà noté) ne doit pas changer");
  assert.deepStrictEqual(after.rounds[1], before.rounds[1], "Le tour 2 (déjà noté) ne doit pas changer");
  assert.deepStrictEqual(after.rounds[2], before.rounds[2], "Le tour 3 (déjà noté) ne doit pas changer");

  // Le nouveau tour 4 (jamais joué) peut, lui, intégrer Zoé normalement.
  const round4Players = new Set(after.rounds[3].flatMap(([t1, t2]) => [...t1, ...t2]));
  const round4Benched = new Set(after.benches[3]);
  assert.ok(round4Players.has("Zoe") || round4Benched.has("Zoe"), "Zoé doit apparaître au tour 4 (jouée ou au banc)");
});

// ---------------------------------------------------------------------------
// ÉQUILIBRAGE OPTIONNEL PAR NIVEAU (levelGapPenalty / bestSplitForFour / scheduleRotations)
// ---------------------------------------------------------------------------

test("levelGapPenalty est toujours nulle sans wBalance ou sans niveaux", () => {
  assert.strictEqual(levelGapPenalty(["A", "B"], ["C", "D"], 0, { A: 1, B: 1, C: 5, D: 5 }), 0);
  assert.strictEqual(levelGapPenalty(["A", "B"], ["C", "D"], 5, null), 0);
});

test("levelGapPenalty est nulle quand tout le monde est au niveau neutre par défaut (3)", () => {
  assert.strictEqual(levelGapPenalty(["A", "B"], ["C", "D"], 5, {}), 0);
});

test("levelGapPenalty pénalise l'écart de niveau entre les deux équipes", () => {
  // Équipe 1 : niveaux 1+1=2, Équipe 2 : niveaux 5+5=10, écart = 8
  const levels = { A: 1, B: 1, C: 5, D: 5 };
  assert.strictEqual(levelGapPenalty(["A", "B"], ["C", "D"], 1, levels), 8);
  assert.strictEqual(levelGapPenalty(["A", "B"], ["C", "D"], 2, levels), 16);
});

test("bestSplitForFour choisit la même répartition avec ou sans wBalance/levels quand les niveaux sont absents (non-régression)", () => {
  const teammateCount = new Map();
  const opponentCount = new Map();
  const playsCount = new Map();

  const withoutLevels = bestSplitForFour(["A", "B", "C", "D"], teammateCount, opponentCount, playsCount, 10, 3, 1, true);
  const withDefaultLevels = bestSplitForFour(["A", "B", "C", "D"], teammateCount, opponentCount, playsCount, 10, 3, 1, true, 5, {});

  assert.deepStrictEqual(withDefaultLevels.match, withoutLevels.match);
  assert.strictEqual(withDefaultLevels.score, withoutLevels.score);
});

test("bestSplitForFour équilibre les niveaux quand ils sont explicitement renseignés", () => {
  const teammateCount = new Map();
  const opponentCount = new Map();
  const playsCount = new Map();
  // A et D sont les deux plus forts (5), B et C les deux plus faibles (1) :
  // sans contrainte d'historique (compteurs vides), un wBalance élevé doit
  // produire l'équipe la plus équilibrée possible : (A,B) vs (C,D) ou
  // (A,C) vs (B,D) — jamais (A,D) vs (B,C), qui maximise l'écart (8 vs 0).
  const levels = { A: 5, B: 1, C: 1, D: 5 };
  const { match } = bestSplitForFour(["A", "B", "C", "D"], teammateCount, opponentCount, playsCount, 10, 3, 1, true, 10, levels);

  const [t1, t2] = match;
  const unbalanced = (t1.includes("A") && t1.includes("D")) || (t2.includes("A") && t2.includes("D"));
  assert.ok(!unbalanced, `A et D (les deux plus forts) ne devraient pas être dans la même équipe : ${JSON.stringify(match)}`);
});

test("scheduleRotations produit un planning strictement identique avec ou sans levelsMap, à wBalance fixé (non-régression)", () => {
  const players = makePlayers(12);
  const optionsWithBalance = { ...DEFAULT_OPTIONS, wBalance: 8 };

  const withoutLevelsMap = scheduleRotations([...players], 3, 6, "seed-levels-1", optionsWithBalance, noPresence());
  const withEmptyLevelsMap = scheduleRotations([...players], 3, 6, "seed-levels-1", optionsWithBalance, noPresence(), [], {});
  const withNeutralLevelsMap = scheduleRotations(
    [...players], 3, 6, "seed-levels-1", optionsWithBalance, noPresence(), [],
    Object.fromEntries(players.map(p => [p, 3]))
  );

  assert.strictEqual(JSON.stringify(withEmptyLevelsMap.rounds), JSON.stringify(withoutLevelsMap.rounds));
  assert.strictEqual(JSON.stringify(withNeutralLevelsMap.rounds), JSON.stringify(withoutLevelsMap.rounds));
});

test("scheduleRotations sans wBalance (undefined, comme avant cette fonctionnalité) est inchangé même avec des niveaux renseignés", () => {
  const players = makePlayers(8);
  const levelsMap = { P1: 5, P2: 5, P3: 1, P4: 1, P5: 5, P6: 1, P7: 5, P8: 1 };

  const withLevelsNoBalance = scheduleRotations([...players], 2, 4, "seed-levels-2", DEFAULT_OPTIONS, noPresence(), [], levelsMap);
  const withoutLevelsAtAll = scheduleRotations([...players], 2, 4, "seed-levels-2", DEFAULT_OPTIONS, noPresence());

  assert.strictEqual(JSON.stringify(withLevelsNoBalance.rounds), JSON.stringify(withoutLevelsAtAll.rounds));
});

test("mémoire des semaines précédentes vide : planning strictement identique (non-régression)", () => {
  const players = makePlayers(15);
  const plain = scheduleRotations([...players], 4, 8, "seed-mem-1", DEFAULT_OPTIONS, noPresence());
  const withEmpty = scheduleRotations([...players], 4, 8, "seed-mem-1", DEFAULT_OPTIONS, noPresence(), [], {}, buildPriorCounts([]));
  assert.strictEqual(JSON.stringify(withEmpty.rounds), JSON.stringify(plain.rounds));
});

test("mémoire des semaines précédentes : moins de duos répétés d'une semaine à l'autre, stats de session inchangées", () => {
  const players = makePlayers(15);
  const sessionPairs = (res) => countSessionPairs(res.rounds.map(matches => ({ matches })));
  const repeatedDuos = (prev, next) => Object.keys(next.t).filter(k => prev.t[k]).length;

  let withMemory = 0;
  let withoutMemory = 0;
  for (let i = 0; i < 10; i++) {
    const week1 = scheduleRotations([...players], 4, 8, `semaine1-${i}`, DEFAULT_OPTIONS, noPresence());
    const pairs1 = sessionPairs(week1);
    const week2Plain = scheduleRotations([...players], 4, 8, `semaine2-${i}`, DEFAULT_OPTIONS, noPresence());
    const week2Mem = scheduleRotations([...players], 4, 8, `semaine2-${i}`, DEFAULT_OPTIONS, noPresence(), [], {}, buildPriorCounts([pairs1]));
    withoutMemory += repeatedDuos(pairs1, sessionPairs(week2Plain));
    withMemory += repeatedDuos(pairs1, sessionPairs(week2Mem));

    // Les stats renvoyées ne comptent que la session elle-même (entiers).
    const own = sessionPairs(week2Mem).t;
    for (const [k, v] of week2Mem.stats.teammateCount) {
      assert.strictEqual(v, own[k], `duo ${k} : ${v} en stats, ${own[k]} réellement joué`);
    }
  }
  assert.ok(withMemory < withoutMemory, `duos répétés avec mémoire (${withMemory}) devrait être < sans mémoire (${withoutMemory})`);
});

test("adaptPresenceToRounds : un joueur présent jusqu'au bout suit le nombre de tours, un départ prévu reste à son tour", () => {
  // Repro : 4 joueurs ajoutés avec 3 tours, puis passage à 10 tours.
  const presence = { A: { start: 1, end: 3 }, B: { start: 1, end: 3 }, C: { start: 2, end: 3 }, D: { start: 1, end: 2 } };
  adaptPresenceToRounds(presence, 3, 10);
  assert.deepStrictEqual(presence.A, { start: 1, end: 10 });
  assert.deepStrictEqual(presence.C, { start: 2, end: 10 }, "arrivée tardive conservée");
  assert.deepStrictEqual(presence.D, { start: 1, end: 2 }, "départ prévu au tour 2 conservé");

  // Puis retour à 6 tours : les « jusqu'au bout » suivent, tout reste dans les bornes.
  const e = { start: 8, end: 9 };
  presence.E = e;
  adaptPresenceToRounds(presence, 10, 6);
  assert.deepStrictEqual(presence.A, { start: 1, end: 6 });
  assert.deepStrictEqual(presence.E, { start: 6, end: 6 });

  // Avec le planning : les 4 joueurs jouent bien les 10 tours.
  const four = { A: { start: 1, end: 3 }, B: { start: 1, end: 3 }, C: { start: 1, end: 3 }, D: { start: 1, end: 3 } };
  adaptPresenceToRounds(four, 3, 10);
  const result = scheduleRotations(["A", "B", "C", "D"], 1, 10, "seed-presence", DEFAULT_OPTIONS, four);
  assert.ok(result.rounds.every(matches => matches.length === 1), "un match à chaque tour");
});

test("sessions enregistrées avant la sélection des pauses v2 : planning et scores retrouvés avec benchVersion 1", () => {
  // Fixture : vraie session de la version 2.0.1 (sans clé "bv"), scores
  // saisis sur son planning d'origine. Rechargée, elle doit retrouver
  // exactement ce planning pour que chaque score retombe sur son match.
  const state = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "rotation-state.json"), "utf8"));
  assert.strictEqual(state.bv, undefined);
  const players = state.p.split("\n");
  const options = {
    wT: Number(state.wt), wO: Number(state.wo), wP: Number(state.wp), wBalance: Number(state.wbal),
    beamWidth: Number(state.bw), partnerK: Number(state.pk), squareRepeats: state.sq, avoidB2B: state.b2b, benchVersion: 1
  };
  const result = scheduleRotations(players, Number(state.c), Number(state.r), state.s, options, state.pr, [], state.lv);
  let found = 0;
  result.rounds.forEach((matches, r) => matches.forEach((match, m) => {
    const sc = readMatchScore(state.sc, r, m, match);
    if (sc && sc["1"] != null && sc["2"] != null) found++;
  }));
  assert.strictEqual(found, Object.keys(state.sc).length, "chaque score enregistré retrouve son match");
});

test("formats dynamiques : corriger un score du tour 1 ne change pas le tour 2 déjà lancé", () => {
  // Repro : tour 1 noté, tour 2 lancé (en cours de jeu, sans score), puis
  // correction d'un score du tour 1 qui inverse le vainqueur.
  for (const format of ["montante", "mexicano"]) {
    const players = makePlayers(8);
    const run = (scores, frozen) => scheduleDynamicFormat(format, [...players], 2, 4, "lance", DEFAULT_OPTIONS, noPresence(), frozen, {}, scores);
    const scores = Object.create(null);
    let result = run(scores, []);
    result.rounds[0].forEach(m => { writeMatchScore(scores, 0, m, "1", 11); writeMatchScore(scores, 0, m, "2", 5); });
    result = run(scores, getDynamicFrozenRounds(result, scores, [1]));
    const round2 = JSON.stringify(result.rounds[1]);

    // Correction : sur le terrain 1 du tour 1, c'est finalement l'équipe 2 qui gagne.
    const m0 = result.rounds[0][0];
    writeMatchScore(scores, 0, m0, "1", 6);
    writeMatchScore(scores, 0, m0, "2", 11);
    const corrected = run(scores, getDynamicFrozenRounds(result, scores, [1]));
    assert.strictEqual(JSON.stringify(corrected.rounds[1]), round2, `${format} : le tour 2 lancé a changé`);
    assert.strictEqual(corrected.provisional[1], false, `${format} : un tour lancé n'est jamais provisoire`);

    // Sans tour lancé, le tour 2 suit bien la correction (comportement voulu).
    const notStarted = run(scores, getDynamicFrozenRounds(result, scores, []));
    assert.notStrictEqual(JSON.stringify(notStarted.rounds[1]), round2, `${format} : le tour 2 non lancé aurait dû être recalculé`);
  }
});

test("mexicano : moyenne par match, puis victoires, puis niveau, puis graine ; « pas encore joué » en dernier", () => {
  const p = (name, m, pf, w, level, seedIndex) => ({ name, m, pf, w, level, seedIndex });
  const sorted = [
    p("Total", 4, 40, 1, 3, 0),        // moyenne 10, 1 victoire
    p("Moyenne", 2, 22, 1, 3, 1),      // moyenne 11 : devant malgré moins de points au total
    p("Victoires", 2, 20, 2, 3, 2),    // moyenne 10, plus de victoires que Total
    p("Niveau", 2, 20, 2, 4, 3),       // même moyenne et victoires, meilleur niveau
    p("Neuf5", 0, 0, 0, 5, 4),         // pas encore joué
    p("Neuf2", 0, 0, 0, 2, 5)
  ].sort(compareMexicanoStanding).map(x => x.name);
  assert.deepStrictEqual(sorted, ["Moyenne", "Niveau", "Victoires", "Total", "Neuf5", "Neuf2"]);
});

test("mexicano : pour former les groupes, un joueur qui n'a pas encore joué est placé selon son niveau", () => {
  const played = Array.from({ length: 8 }, (_, i) => ({ name: `J${i}`, m: 2, pf: 20 - i, w: 1, level: 3, seedIndex: i }));
  const order = (level) => mexicanoGroupOrder([...played, { name: "Nouveau", m: 0, pf: 0, w: 0, level, seedIndex: 99 }]);
  assert.strictEqual(order(5).indexOf("Nouveau"), 0, "niveau 5 : en tête");
  assert.strictEqual(order(3).indexOf("Nouveau"), 4, "niveau 3 : au milieu");
  assert.strictEqual(order(1).indexOf("Nouveau"), 8, "niveau 1 : en fin");
});

test("mexicano : le classement suit l'ordre des groupes ; les autres formats gardent leur tri", () => {
  const players = makePlayers(8);
  const scores = Object.create(null);
  const result = scheduleDynamicFormat("mexicano", [...players], 2, 2, "classement", DEFAULT_OPTIONS, noPresence(), [], { P1: 5 }, scores);
  result.rounds[0].forEach((m, k) => { writeMatchScore(scores, 0, m, "1", 11); writeMatchScore(scores, 0, m, "2", 3 + k); });
  const next = scheduleDynamicFormat("mexicano", [...players], 2, 2, "classement", DEFAULT_OPTIONS, noPresence(), getDynamicFrozenRounds(result, scores, [0]), { P1: 5 }, scores);
  const { sortedPlayers } = computePlayerStats(players, next.rounds.slice(0, 1), scores, { format: "mexicano", levels: { P1: 5 }, seedText: "classement" });
  // Groupes du tour 2 = classement après le tour 1, 4 par 4 dans l'ordre.
  const groups = next.rounds[1].map(match => match.flat().sort());
  const ranked = sortedPlayers.map(r => r.name);
  assert.deepStrictEqual(groups, [ranked.slice(0, 4).sort(), ranked.slice(4, 8).sort()]);
  assert.ok(sortedPlayers.every(r => typeof r.avgPoints === "number"));

  // Format équilibré : tri par taux de victoire inchangé.
  const plain = computePlayerStats(players, next.rounds.slice(0, 1), scores);
  for (let i = 1; i < plain.sortedPlayers.length; i++) {
    assert.ok(plain.sortedPlayers[i - 1].winRate >= plain.sortedPlayers[i].winRate);
  }
});

// ---------------------------------------------------------------------------
// Calcul dans un Web Worker (js/app/schedule-worker.js) : sortie identique
// ---------------------------------------------------------------------------

/**
 * Exécute le vrai fichier du worker dans un contexte isolé qui imite un
 * worker (self, importScripts, postMessage), avec la copie structurée entre
 * la page et le worker (structuredClone) dans les deux sens.
 */
function runInFakeWorker(args) {
  const workerDir = path.join(__dirname, "..", "js", "app");
  const messages = [];
  const sandbox = {
    postMessage: (msg) => messages.push(structuredClone(msg)),
    importScripts: (...files) => files.forEach(f => vm.runInContext(fs.readFileSync(path.join(workerDir, f), "utf8"), sandbox, { filename: f }))
  };
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(workerDir, "schedule-worker.js"), "utf8"), sandbox, { filename: "schedule-worker.js" });
  sandbox.self.onmessage({ data: structuredClone({ id: 1, args }) });
  return messages;
}

/** Sérialisation comparable (Map -> paires triées), quel que soit le realm. */
function canonical(value) {
  return JSON.stringify(value, (k, v) => (v instanceof Map || Object.prototype.toString.call(v) === "[object Map]"
    ? [...v.entries()].sort(([a], [b]) => String(a).localeCompare(String(b)))
    : v));
}

test("worker : planning identique au calcul dans la page (présences, niveaux, mémoire, tours figés)", () => {
  const players = ["Alice", "Bruno", "Chloé", "David", "Emma", "Farid", "Gaëlle", "Hugo", "Inès", "Jules", "Karim", "__proto__"];
  const nullProto = (o) => Object.assign(Object.create(null), o);
  const presence = nullProto({ Karim: { start: 3, end: 8 }, __proto__: { start: 1, end: 5 } });
  Object.defineProperty(presence, "__proto__", { value: { start: 1, end: 5 }, enumerable: true, configurable: true, writable: true });
  const levels = nullProto({ Alice: 5, Bruno: 1 });
  Object.defineProperty(levels, "__proto__", { value: 4, enumerable: true, configurable: true, writable: true });
  const options = { wT: 5, wO: 2, wP: 1, wBalance: 3, beamWidth: 60, partnerK: 10, squareRepeats: true, avoidB2B: true, benchVersion: 2 };
  const prior = buildPriorCounts([{ t: { "Alice|Bruno": 2 }, o: { "Chloé|David": 1 } }]);
  const first = scheduleRotations(players, 3, 4, "graine", options, presence, [], levels, prior);
  const frozen = first.rounds.slice(0, 2).map((matches, i) => ({ matches, benched: first.benches[i] }));
  for (const frozenRounds of [[], frozen]) {
    const args = [players, 3, 10, "graine", options, presence, frozenRounds, levels, prior];
    const direct = scheduleRotations(...args);
    const messages = runInFakeWorker(args);
    const done = messages.find(m => m.type === "done");
    assert.ok(done, `pas de résultat : ${JSON.stringify(messages.filter(m => m.type === "error"))}`);
    assert.strictEqual(canonical(done.result), canonical(direct));
    assert.deepStrictEqual(messages.filter(m => m.type === "progress").map(m => m.done), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  }
});

test("worker : erreur renvoyée comme message (moins de 4 joueurs)", () => {
  const messages = runInFakeWorker([["A", "B", "C"], 1, 2, "x", {}, {}, [], {}, null]);
  assert.deepStrictEqual(messages.map(m => m.type), ["error"]);
  assert.match(messages[0].message, /4 joueurs/);
});

test("progression : sans effet sur le planning", () => {
  const players = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
  const calls = [];
  const options = { wT: 5, wO: 2, wP: 1, wBalance: 3, beamWidth: 40, partnerK: 10, squareRepeats: true, avoidB2B: true };
  const withProgress = scheduleRotations(players, 2, 6, "s", options, {}, [], {}, null, (d, t) => calls.push(`${d}/${t}`));
  assert.strictEqual(canonical(withProgress), canonical(scheduleRotations(players, 2, 6, "s", options, {})));
  assert.deepStrictEqual(calls, ["1/6", "2/6", "3/6", "4/6", "5/6", "6/6"]);
});

// ---------------------------------------------------------------------------

console.log(`\n${passed} test(s) réussi(s), ${failed} échoué(s).`);
process.exitCode = failed > 0 ? 1 : 0;
