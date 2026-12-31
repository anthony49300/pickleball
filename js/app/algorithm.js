"use strict";
// Note : passer de <script type="module"> à un script classique (voir index.html) permet
// d'ouvrir index.html directement en double-cliquant (file://), sans serveur local — les
// navigateurs bloquent le chargement des modules ES par CORS sous file://. Ce fichier n'utilise
// aucun import/export, donc le mode module ne servait qu'à activer le mode strict implicitement ;
// on le restaure explicitement ici pour conserver un comportement identique.

// =============================================================================
// GENERATEUR ALEATOIRE PSEUDO-RANDOM (SEEDED RNG)
// Permet de reproduire exactement les mêmes tirages à partir d'une même clé (seed)
// =============================================================================

/**
 * Génère une fonction de hachage 32-bit à partir d'une chaîne de caractères.
 * @param {string} str - La clé (seed) sous forme de texte.
 * @returns {function(): number} - Fonction renvoyant un entier 32-bit.
 */
function xmur3(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

/**
 * Algorithme SFC32 (Simple Fast Counter 32-bit) pour générer des nombres flottants entre 0 et 1.
 */
function sfc32(a, b, c, d) {
  return function () {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

/**
 * Crée le générateur de nombres aléatoires basé sur la clé fournie.
 * @param {string} seedText - La graine de génération.
 * @returns {function(): number} - Fonction renvoyant un nombre entre 0 et 1.
 */
function makeRng(seedText) {
  const seedStr = (seedText ?? "").trim();
  if (!seedStr) return Math.random;
  const seedGen = xmur3(seedStr);
  return sfc32(seedGen(), seedGen(), seedGen(), seedGen());
}

/**
 * Mélange un tableau en place selon l'algorithme de Fisher-Yates et un générateur défini.
 */
function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

/**
 * Renvoie une copie mélangée d'un tableau sans altérer le tableau d'origine.
 */
function shuffled(arr, rng) {
  const copy = [...arr];
  shuffleInPlace(copy, rng);
  return copy;
}

/**
 * Génère une clé aléatoire par défaut si aucune clé n'est saisie.
 */
function generateSeed() {
  return Math.random().toString(36).slice(2, 10);
}


// =============================================================================
// UTILITAIRES DE MATCHMAKING & COMPTAGE DES PAIRS
// =============================================================================

/**
 * Crée une clé unique et ordonnée pour représenter une paire de joueurs (ex: "Alice||Bob").
 */
function pairKey(a, b) {
  return a < b ? `${a}||${b}` : `${b}||${a}`;
}

/**
 * Extrait un compteur depuis un objet Map (renvoie 0 par défaut si absent).
 */
function getCount(map, key) {
  return map.get(key) ?? 0;
}

/**
 * Incrémente la valeur associée à une clé dans un Map.
 */
function incCount(map, key, amt = 1) {
  map.set(key, (map.get(key) ?? 0) + amt);
}

/**
 * Valeur PROPRE d'une table indexée par nom (niveaux, présences...) : jamais
 * une propriété héritée de Object.prototype. Sans ça, un joueur nommé
 * "constructor" ou "toString" lirait une fonction au lieu de son niveau.
 */
function ownValue(obj, key) {
  return obj != null && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

/**
 * Échappe les caractères HTML sensibles d'une chaîne avant toute injection via innerHTML.
 * Indispensable pour toute donnée saisie par l'utilisateur (noms de joueurs, terrains, seed…)
 * afin d'éviter les failles XSS (ex: un nom de joueur du type "<img src=x onerror=...>").
 */
function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Formate l'affichage texte d'une rencontre.
 */
function fmtMatch(match) {
  const [t1, t2] = match;
  return `${t1.join(" & ")} contre ${t2.join(" & ")}`;
}

/**
 * Clé de stockage d'un score, basée sur QUI joue à ce tour (composition du
 * match) plutôt que sur sa simple position round-match dans le planning.
 * Indispensable : le planning peut être régénéré (nouvelle graine, arrivée/
 * départ d'un joueur...) avec une composition différente à cette même
 * position — sans cette clé, un score resterait "collé" à la position et se
 * retrouverait attribué à un tout autre match (voir readMatchScore).
 * @param {number} roundIdx
 * @param {Array} match - [team1, team2], chaque équipe étant 1 ou 2 noms
 * @returns {string}
 */
function matchScoreKey(roundIdx, match) {
  const [t1, t2] = match;
  const allPlayers = [...t1, ...t2].sort();
  return `${roundIdx}::${allPlayers.join("|")}`;
}

/**
 * Lit le score enregistré pour un match, en identifiant le bon enregistrement
 * par composition (voir matchScoreKey) plutôt que par position. Gère le cas
 * où la même composition est retrouvée mais avec équipe 1/équipe 2 inversées
 * par rapport à la saisie d'origine (le score est alors renvoyé en miroir,
 * plutôt que silencieusement attribué à la mauvaise équipe). Repli sur
 * l'ancienne clé positionnelle "round-match" pour une session enregistrée
 * avant l'introduction de cette clé (compatibilité).
 * @param {Object} scoresStore - window.__PB_SCORES__
 * @param {number} roundIdx
 * @param {number} matchIdx
 * @param {Array} match
 * @returns {{'1': number|null, '2': number|null}|null}
 */
function readMatchScore(scoresStore, roundIdx, matchIdx, match) {
  const key = matchScoreKey(roundIdx, match);
  const entry = scoresStore[key];
  if (entry) {
    const sortedTeam1 = match[0].slice().sort().join("|");
    if (entry.teamA === sortedTeam1) return { '1': entry['1'] ?? null, '2': entry['2'] ?? null };
    // Composition identique, mais équipes inversées par rapport à la saisie
    // d'origine (ex: le tirage a reconstruit team1/team2 dans l'autre sens).
    return { '1': entry['2'] ?? null, '2': entry['1'] ?? null };
  }
  const legacyKey = `${roundIdx}-${matchIdx}`;
  return scoresStore[legacyKey] || null;
}

/**
 * Enregistre le score d'un côté ("1" ou "2") d'un match, sous la clé par
 * composition (voir matchScoreKey). `teamA` (la composition de l'équipe côté
 * "1" au moment de la toute première saisie sur ce match) n'est posé qu'à la
 * création de l'entrée, pour que readMatchScore puisse ensuite détecter un
 * éventuel retournement équipe1/équipe2 lors d'une régénération.
 * @param {Object} scoresStore - window.__PB_SCORES__ (mutable)
 * @param {number} roundIdx
 * @param {Array} match
 * @param {"1"|"2"} side
 * @param {number|null} value
 */
function writeMatchScore(scoresStore, roundIdx, match, side, value) {
  const key = matchScoreKey(roundIdx, match);
  if (!scoresStore[key]) {
    scoresStore[key] = { teamA: match[0].slice().sort().join("|") };
  }
  scoresStore[key][side] = value;
}

/**
 * Construit le paramètre `frozenRounds` à passer à scheduleRotations, à
 * partir du dernier planning affiché et des scores déjà saisis : tous les
 * tours jusqu'au dernier ayant au moins un score enregistré sont gelés (voir
 * scheduleRotations), pour qu'une régénération (nouvelle graine, arrivée/
 * départ d'un joueur...) ne rejoue jamais un tour déjà noté sous un autre
 * planning. Les tours au-delà de ce point (jamais notés) sont laissés vides
 * ici, pour que scheduleRotations les recalcule normalement.
 * @param {{rounds: Array, benches: Array}|null} previousResult - window.__PB_LAST_RESULT__
 * @param {Object} scoresStore - window.__PB_SCORES__
 * @returns {Array<{matches: Array, benched: string[]}>}
 */
function getFrozenRounds(previousResult, scoresStore) {
  if (!previousResult || !previousResult.rounds) return [];
  const { rounds, benches } = previousResult;

  let lastScoredIdx = -1;
  rounds.forEach((matches, rIdx) => {
    matches.forEach((match, mIdx) => {
      const sc = readMatchScore(scoresStore, rIdx, mIdx, match);
      if (sc && sc['1'] != null && sc['2'] != null) lastScoredIdx = rIdx;
    });
  });
  if (lastScoredIdx === -1) return [];

  const frozenRounds = [];
  for (let r = 0; r <= lastScoredIdx; r++) {
    frozenRounds.push({ matches: rounds[r], benched: benches[r] || [] });
  }
  return frozenRounds;
}

/**
 * Adapte les plages de présence (arrivées/départs) à un nouveau nombre de
 * tours. Un joueur présent jusqu'au dernier tour (end >= ancien total) le
 * reste : sa fin suit le nouveau total. Un départ prévu plus tôt garde son
 * tour, ramené dans les bornes si le nombre de tours diminue. Sans ça, un
 * joueur ajouté quand la session comptait 3 tours restait « jusqu'à T3 »
 * après être passé à 10 tours, et les tours suivants se retrouvaient vides.
 * @param {Object<string,{start:number,end:number}>} presence - modifié en place
 * @param {number} previousTotal
 * @param {number} nextTotal
 */
function adaptPresenceToRounds(presence, previousTotal, nextTotal) {
  if (!presence || !(previousTotal > 0) || !(nextTotal > 0) || previousTotal === nextTotal) return;
  for (const name of Object.keys(presence)) {
    const pr = presence[name];
    if (!pr) continue;
    const end = pr.end >= previousTotal ? nextTotal : Math.min(pr.end, nextTotal);
    pr.start = Math.min(pr.start, nextTotal);
    pr.end = Math.max(end, pr.start);
  }
}

/**
 * Statistiques individuelles de la session (classement, podium, badges), à
 * partir du planning et des scores saisis. Indexées dans une Map par nom de
 * joueur (et non un objet {}) : un joueur nommé "__proto__" ou "constructor"
 * y est un joueur comme un autre, il a bien sa ligne au classement.
 * Fonction pure (aucun accès au DOM), testée dans tests/security.test.js.
 * @param {string[]} players
 * @param {Array} rounds - result.rounds (voir scheduleRotations)
 * @param {Object} scoresStore - window.__PB_SCORES__
 * @returns {{sortedPlayers: Array, pairWins: Map<string,number>, hasAnyScore: boolean, scoredMatches: number, totalMatches: number}}
 */
/**
 * Ordre de la graine pour les formats dynamiques (premier tirage de
 * scheduleDynamicFormat) : départage final du mexicano, partagé avec le
 * classement.
 * @returns {string[]}
 */
function seedOrderOf(players, seedText) {
  return shuffled(players, makeRng(seedText));
}

/**
 * Comparateur du mexicano, commun à la formation des groupes et au
 * classement : moyenne de points marqués par match joué, puis victoires,
 * puis niveau, puis ordre de la graine. Une moyenne (et non un total) ne
 * pénalise pas un joueur qui vient d'être en pause. Ceux qui n'ont pas
 * encore joué passent après tous les autres, entre eux par niveau.
 * @param {{m: number, pf: number, w: number, level: number, seedIndex: number}} a
 * @param {{m: number, pf: number, w: number, level: number, seedIndex: number}} b
 */
function compareMexicanoStanding(a, b) {
  const playedA = a.m > 0;
  const playedB = b.m > 0;
  if (playedA !== playedB) return playedA ? -1 : 1;
  if (playedA) {
    const byAverage = b.pf / b.m - a.pf / a.m;
    if (byAverage !== 0) return byAverage;
    if (b.w !== a.w) return b.w - a.w;
  }
  return (b.level - a.level) || (a.seedIndex - b.seedIndex);
}

/**
 * Ordre des joueurs pour former les groupes du mexicano (le premier groupe
 * de 4 joue sur le terrain 1). Ceux qui ont joué sont classés par
 * compareMexicanoStanding ; un joueur qui n'a pas encore joué est placé
 * selon son niveau, à hauteur proportionnelle (niveau 5 en tête, 3 au
 * milieu, 1 en fin), pour ne pas finir d'office sur le dernier terrain.
 * @param {Array<{name: string, m: number, pf: number, w: number, level: number, seedIndex: number}>} standings
 * @returns {string[]}
 */
function mexicanoGroupOrder(standings) {
  const played = standings.filter(s => s.m > 0).sort(compareMexicanoStanding);
  const notPlayed = standings.filter(s => s.m === 0).sort(compareMexicanoStanding);
  const keyed = played.map((s, i) => ({ name: s.name, key: i }));
  notPlayed.forEach((s, i) => {
    // Juste avant le joueur classé à cette position ; départage stable.
    keyed.push({ name: s.name, key: ((5 - s.level) / 4) * played.length - 0.5 + i / 1000 });
  });
  return keyed.sort((a, b) => a.key - b.key).map(k => k.name);
}

function computePlayerStats(players, rounds, scoresStore, options = {}) {
  const playersStats = new Map();
  players.forEach(p => {
    playersStats.set(p, { w: 0, l: 0, pf: 0, pa: 0, m: 0, maxWin: 0, maxLoss: 0, streak: 0, closeWins: 0, closeLosses: 0, results: [] });
  });

  // Seuls des entiers 0-99 comptent comme score (voir toScore, sanitize.js).
  const asScore = v => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 99 ? v : null);

  let hasAnyScore = false;
  let scoredMatches = 0;
  let totalMatches = 0;
  const pairWins = new Map();

  rounds.forEach((matches, rIdx) => {
    matches.forEach((match, mIdx) => {
      totalMatches++;
      const scores = readMatchScore(scoresStore, rIdx, mIdx, match);
      const s1 = asScore(scores?.['1']);
      const s2 = asScore(scores?.['2']);
      if (s1 === null || s2 === null) return;

      hasAnyScore = true;
      scoredMatches++;
      const [t1, t2] = match;

      const updateTeamStats = (team, ptsFor, ptsAgainst) => {
        team.forEach(p => {
          const stats = playersStats.get(p);
          if (!stats) return;
          stats.m++;
          stats.pf += ptsFor;
          stats.pa += ptsAgainst;
          const margin = Math.abs(ptsFor - ptsAgainst);
          if (ptsFor > ptsAgainst) {
            stats.w++;
            stats.maxWin = Math.max(stats.maxWin, ptsFor - ptsAgainst);
            stats.streak = stats.streak >= 0 ? stats.streak + 1 : 1;
            if (margin <= 2) stats.closeWins++;
            stats.results.push("W");
          } else if (ptsFor < ptsAgainst) {
            stats.l++;
            stats.maxLoss = Math.max(stats.maxLoss, ptsAgainst - ptsFor);
            stats.streak = stats.streak <= 0 ? stats.streak - 1 : -1;
            if (margin <= 2) stats.closeLosses++;
            stats.results.push("L");
          }
        });
      };

      updateTeamStats(t1, s1, s2);
      updateTeamStats(t2, s2, s1);

      if (s1 > s2 && t1.length > 1) incCount(pairWins, pairKey(t1[0], t1[1]));
      if (s2 > s1 && t2.length > 1) incCount(pairWins, pairKey(t2[0], t2[1]));
    });
  });

  // Tri selon les règles de départage (Taux de victoire -> Différentiel moyen -> Victoires brutes),
  // sauf en mexicano (voir plus bas).
  // Le taux de victoire passe avant le nombre de victoires brutes pour ne pas
  // défavoriser un joueur qui a simplement moins joué (rotation du banc) mais
  // gagné dans les mêmes proportions (ex: 2V/2 ne doit pas être classé après
  // 3V/3 uniquement parce qu'il totalise moins de victoires).
  const ranked = [...playersStats.entries()].map(([name, stats]) => {
    const winRate = stats.m > 0 ? stats.w / stats.m : 0;
    const avgDiff = stats.m > 0 ? (stats.pf - stats.pa) / stats.m : 0;
    const avgPoints = stats.m > 0 ? stats.pf / stats.m : 0;
    return { name, ...stats, diff: stats.pf - stats.pa, winRate, avgDiff, avgPoints, notPlayed: stats.m === 0 };
  });

  // Mexicano : même comparateur que la formation des groupes (voir
  // compareMexicanoStanding). Options : { format, levels, seedText, seedPlayers }.
  let sortedPlayers;
  if (options.format === "mexicano") {
    const seedIndex = new Map(seedOrderOf(options.seedPlayers || players, options.seedText || "").map((p, i) => [p, i]));
    ranked.forEach(r => {
      r.level = ownValue(options.levels, r.name) ?? 3;
      r.seedIndex = seedIndex.get(r.name) ?? Number.MAX_SAFE_INTEGER;
    });
    sortedPlayers = ranked.sort(compareMexicanoStanding);
  } else {
    sortedPlayers = ranked.sort((a, b) => {
      if (b.winRate !== a.winRate) return b.winRate - a.winRate; // 1. Taux de victoire
      if (b.avgDiff !== a.avgDiff) return b.avgDiff - a.avgDiff; // 2. Différentiel moyen par match
      return b.w - a.w;                                           // 3. Victoires brutes
    });
  }

  return { sortedPlayers, pairWins, hasAnyScore, scoredMatches, totalMatches };
}

/**
 * Tours figés des formats montante-descendante et mexicano : ceux de
 * getFrozenRounds (jusqu'au dernier tour noté) ET tous ceux jusqu'au dernier
 * tour lancé (bouton « Lancer le tour » ou premier score complet, voir
 * startedRounds dans l'état). Un tour lancé se joue sur le terrain : corriger
 * un score d'un tour précédent ne doit plus jamais changer ses équipes.
 * @param {{rounds: Array, benches: Array}|null} previousResult
 * @param {Object} scoresStore
 * @param {number[]} startedRounds - index (0-based) des tours lancés
 * @returns {Array<{matches: Array, benched: string[]}>}
 */
function getDynamicFrozenRounds(previousResult, scoresStore, startedRounds = []) {
  if (!previousResult || !previousResult.rounds) return [];
  const scored = getFrozenRounds(previousResult, scoresStore).length;
  const lastStarted = Math.max(-1, ...startedRounds.filter(r => Number.isInteger(r) && r < previousResult.rounds.length));
  const count = Math.max(scored, lastStarted + 1);
  const frozen = [];
  for (let r = 0; r < count; r++) {
    frozen.push({ matches: previousResult.rounds[r], benched: previousResult.benches[r] || [] });
  }
  return frozen;
}

/**
 * Extrait les N paires les plus fréquentes à partir d'une Map de statistiques.
 */
function topPairs(map, limit = 15) {
  const arr = [...map.entries()].filter(([, v]) => v > 0);
  arr.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return arr.slice(0, limit);
}


// =============================================================================
// ALGORITHME BEAM SEARCH (OPTIMISATION DES ROTATIONS)
// =============================================================================

/**
 * Calcule la pénalité liée au fait de mettre deux joueurs ensemble dans une équipe.
 */
function scoreTeam(a, b, teammateCount, playsCount, wT, wP, squareRepeats) {
  const t = getCount(teammateCount, pairKey(a, b));
  const tPen = squareRepeats ? t * t : t;
  const pPen = (playsCount.get(a) ?? 0) + (playsCount.get(b) ?? 0);
  return wT * tPen + wP * pPen;
}

/**
 * Calcule la pénalité d'affrontement entre deux équipes (4 joueurs).
 */
function scoreOpponents(a, b, c, d, opponentCount, wO, squareRepeats) {
  const vals = [
    getCount(opponentCount, pairKey(a, c)),
    getCount(opponentCount, pairKey(a, d)),
    getCount(opponentCount, pairKey(b, c)),
    getCount(opponentCount, pairKey(b, d)),
  ];
  const sum = vals.reduce((acc, v) => acc + (squareRepeats ? v * v : v), 0);
  return wO * sum;
}

/**
 * Pénalité d'écart de niveau entre deux équipes de 2, pour favoriser des
 * équipes de force équivalente quand un niveau a été renseigné (voir
 * window.__PB_LEVELS__, optionnel). Un joueur sans niveau renseigné compte
 * pour 3 (valeur neutre du milieu de l'échelle 1-5) : tant qu'aucun niveau
 * n'est saisi nulle part, tous les joueurs valent 3, l'écart est donc
 * toujours nul et cette pénalité n'a STRICTEMENT AUCUN effet — le
 * comportement par défaut (fonctionnalité non utilisée) reste identique à
 * avant son introduction, quelle que soit la valeur de wBalance.
 */
function levelGapPenalty(team1, team2, wBalance, levels) {
  if (!wBalance || !levels) return 0;
  const lvl = p => ownValue(levels, p) ?? 3;
  const sum1 = lvl(team1[0]) + lvl(team1[1]);
  const sum2 = lvl(team2[0]) + lvl(team2[1]);
  return wBalance * Math.abs(sum1 - sum2);
}

/**
 * Trouve la meilleure combinaison d'équipes possible pour un groupe de 4 joueurs.
 */
function bestSplitForFour(p4, teammateCount, opponentCount, playsCount, wT, wO, wP, squareRepeats, wBalance = 0, levels = null) {
  const [a, b, c, d] = p4;
  const splits = [
    [a, b, c, d],
    [a, c, b, d],
    [a, d, b, c],
  ];

  let best = null;
  let bestScore = Infinity;

  for (const [x1, x2, y1, y2] of splits) {
    const s =
      scoreTeam(x1, x2, teammateCount, playsCount, wT, wP, squareRepeats) +
      scoreTeam(y1, y2, teammateCount, playsCount, wT, wP, squareRepeats) +
      scoreOpponents(x1, x2, y1, y2, opponentCount, wO, squareRepeats) +
      levelGapPenalty([x1, x2], [y1, y2], wBalance, levels);

    if (s < bestScore) {
      bestScore = s;
      const t1 = [x1, x2].sort();
      const t2 = [y1, y2].sort();
      best = (t2.join() < t1.join()) ? [t2, t1] : [t1, t2];
    }
  }
  return { match: best, score: bestScore };
}

/**
 * Sélectionne équitablement les joueurs qui iront sur le banc pour un tour donné.
 * Évite les passages consécutifs et réduit la répétition des mêmes duos sur le banc.
 */
function pickBenchesByQueue(availablePlayers, benchesNeeded, benchQueue, lastBenchedSet, avoidB2B = true, benchPairCounts = new Map()) {
  if (benchesNeeded <= 0) return [];
  const benched = [];
  const availableSet = new Set(availablePlayers);

  for (const p of availablePlayers) {
    if (!benchQueue.includes(p)) benchQueue.push(p);
  }

  let guard = 0;
  while (benched.length < benchesNeeded && guard < benchQueue.length * 3) {
    guard++;
    const p = benchQueue.shift();

    if (!availableSet.has(p)) continue;

    const canAvoidB2B = avoidB2B && lastBenchedSet.has(p);
    const hasOtherCandidates = benchQueue.some(
      candidate => availableSet.has(candidate) && !lastBenchedSet.has(candidate) && !benched.includes(candidate)
    );

    if (canAvoidB2B && hasOtherCandidates) {
      benchQueue.push(p);
      continue;
    }

    // Évite d'associer deux joueurs qui ont déjà partagé le banc ensemble
    let pairConflict = false;
    if (benched.length > 0 && benchPairCounts) {
      for (const existing of benched) {
        if ((benchPairCounts.get(pairKey(p, existing)) ?? 0) > 0) {
          const hasOtherPairCandidates = benchQueue.some(c => 
            availableSet.has(c) && 
            !benched.includes(c) && 
            (!avoidB2B || !lastBenchedSet.has(c)) &&
            !benched.some(b => (benchPairCounts.get(pairKey(c, b)) ?? 0) > 0)
          );
          if (hasOtherPairCandidates) {
            pairConflict = true;
            break;
          }
        }
      }
    }

    if (pairConflict) {
      benchQueue.push(p);
      continue;
    }

    benched.push(p);
    benchQueue.push(p);
  }

  if (benchPairCounts) {
    for (let i = 0; i < benched.length; i++) {
      for (let j = i + 1; j < benched.length; j++) {
        incCount(benchPairCounts, pairKey(benched[i], benched[j]));
      }
    }
  }

  return benched;
}

/**
 * Sélection des joueurs en pause, version 2 (sessions créées à partir de la
 * version 2.0.2 ; les sessions plus anciennes gardent pickBenchesByQueue
 * ci-dessus, voir le paramètre benchVersion de scheduleRotations).
 *
 * pickBenchesByQueue renvoyait en fin de file tout joueur écarté (pause au
 * tour précédent, duo déjà vu en pause) : l'ordre de la file se dérèglait,
 * et sa boucle bornée pouvait s'arrêter avant d'avoir trouvé assez de
 * joueurs, les places restantes étant alors complétées au hasard. D'où des
 * pauses mal réparties (de 1 à 4 selon les joueurs sur une même session) et
 * des pauses deux tours de suite pourtant évitables.
 *
 * Ici, l'ordre de choix est explicite, par priorité décroissante :
 * 1. pas de pause deux tours de suite (option avoidB2B), dès qu'il y a
 *    assez d'autres joueurs disponibles : contrainte stricte ;
 * 2. le moins de pauses jusqu'ici (équité) ;
 * 3. le plus longtemps sans pause (ordre de la file) ;
 * 4. éviter de remettre ensemble en pause un duo qui l'a déjà été, mais
 *    seulement entre joueurs à égalité sur les points 2 et 3 : jamais au
 *    détriment de l'équité.
 * @param {Map<string,number>} benchCount - pauses de chaque joueur jusqu'ici
 */
function pickBenchesFair(availablePlayers, benchesNeeded, benchQueue, lastBenchedSet, avoidB2B = true, benchPairCounts = new Map(), benchCount = new Map()) {
  if (benchesNeeded <= 0) return [];
  for (const p of availablePlayers) {
    if (!benchQueue.includes(p)) benchQueue.push(p);
  }
  const queueIndex = new Map(benchQueue.map((p, i) => [p, i]));
  const byPriority = (a, b) =>
    (benchCount.get(a) ?? 0) - (benchCount.get(b) ?? 0) || queueIndex.get(a) - queueIndex.get(b);

  const fresh = availablePlayers.filter(p => !(avoidB2B && lastBenchedSet.has(p))).sort(byPriority);
  // Pas assez de joueurs « frais » : on complète avec ceux en pause au tour
  // précédent, les moins souvent en pause d'abord (pause consécutive inévitable).
  const pools = [fresh];
  if (fresh.length < benchesNeeded) pools.push(availablePlayers.filter(p => !fresh.includes(p)).sort(byPriority));

  const benched = [];
  const hasBenchedWith = (p) => benched.some(b => (benchPairCounts?.get(pairKey(p, b)) ?? 0) > 0);
  for (const pool of pools) {
    const remaining = [...pool];
    while (benched.length < benchesNeeded && remaining.length) {
      // Candidats à égalité de pauses avec le premier de la liste : parmi eux,
      // le premier sans duo déjà vu en pause, à défaut le premier tout court.
      const tier = benchCount.get(remaining[0]) ?? 0;
      const tierCandidates = remaining.filter(p => (benchCount.get(p) ?? 0) === tier);
      const choice = tierCandidates.find(p => !hasBenchedWith(p)) ?? tierCandidates[0];
      benched.push(choice);
      remaining.splice(remaining.indexOf(choice), 1);
    }
  }

  // File : les joueurs mis en pause repartent en fin de file (même mise à jour
  // que pickBenchesByQueue, rejouée telle quelle pour les tours figés).
  for (const p of benched) {
    benchQueue.splice(benchQueue.indexOf(p), 1);
    benchQueue.push(p);
  }
  if (benchPairCounts) {
    for (let i = 0; i < benched.length; i++) {
      for (let j = i + 1; j < benched.length; j++) {
        incCount(benchPairCounts, pairKey(benched[i], benched[j]));
      }
    }
  }
  return benched;
}

/**
 * Recherche par faisceau (Beam Search) pour composer les rencontres optimales d'un tour.
 * @param {Object<string,number>} [levelsMap] - voir levelGapPenalty (optionnel)
 */
function beamSearchRound(
  playing, targetMatches, teammateCount, opponentCount, playsCount,
  { wT, wO, wP, beamWidth, partnerK, squareRepeats, wBalance }, rng, levelsMap
) {
  const need = 4 * targetMatches;
  if (targetMatches <= 0 || playing.length < 4) return [];
  if (!rng) rng = Math.random;

  playing = playing.slice(0, need);

  const partnerRank = new Map();
  for (const p of playing) {
    const others = playing.filter(q => q !== p);
    const shuf = shuffled(others, rng);
    shuf.sort((q1, q2) => {
      const s1 = scoreTeam(p, q1, teammateCount, playsCount, wT, wP, squareRepeats);
      const s2 = scoreTeam(p, q2, teammateCount, playsCount, wT, wP, squareRepeats);
      return s1 - s2;
    });
    partnerRank.set(p, shuf.slice(0, Math.max(2, Math.min(partnerK, shuf.length))));
  }

  function pickPivot(remainingSet) {
    const rem = shuffled([...remainingSet], rng);
    let best = rem[0];
    let bestPlays = playsCount.get(best) ?? 0;
    for (let i = 1; i < rem.length; i++) {
      const p = rem[i];
      const pl = playsCount.get(p) ?? 0;
      if (pl > bestPlays) { best = p; bestPlays = pl; }
    }
    return best;
  }

  let beam = [{ score: 0, matches: [], remaining: new Set(playing) }];

  for (let step = 0; step < targetMatches; step++) {
    const cand = [];
    for (const state of beam) {
      if (state.remaining.size < 4) continue;
      const pivot = pickPivot(state.remaining);

      let partners = (partnerRank.get(pivot) ?? []).filter(q => state.remaining.has(q));
      if (!partners.length) partners = [...state.remaining].filter(q => q !== pivot);
      partners = shuffled(partners, rng);

      for (const partner of partners) {
        if (partner === pivot) continue;
        const rem2 = new Set(state.remaining);
        rem2.delete(pivot); rem2.delete(partner);
        if (rem2.size < 2) continue;

        let rem2Arr = shuffled([...rem2], rng);
        rem2Arr.sort((x, y) => {
          const sx = getCount(opponentCount, pairKey(pivot, x)) + getCount(opponentCount, pairKey(partner, x));
          const sy = getCount(opponentCount, pairKey(pivot, y)) + getCount(opponentCount, pairKey(partner, y));
          return sx - sy;
        });

        const shortlist = rem2Arr.slice(0, Math.min(12, rem2Arr.length));
        const idxs = [];
        for (let i = 0; i < shortlist.length; i++) {
          for (let j = i + 1; j < shortlist.length; j++) {
            idxs.push([i, j]);
          }
        }
        shuffleInPlace(idxs, rng);

        for (const [i, j] of idxs) {
          const r = shortlist[i], s = shortlist[j];
          const { match, score: matchScore } = bestSplitForFour(
            [pivot, partner, r, s],
            teammateCount, opponentCount, playsCount, wT, wO, wP, squareRepeats, wBalance, levelsMap
          );

          const futurePen = 0.05 * ((playsCount.get(pivot) ?? 0) + (playsCount.get(partner) ?? 0) + (playsCount.get(r) ?? 0) + (playsCount.get(s) ?? 0));
          const newRemaining = new Set(state.remaining);
          newRemaining.delete(pivot); newRemaining.delete(partner); newRemaining.delete(r); newRemaining.delete(s);

          cand.push({
            score: state.score + matchScore + futurePen,
            matches: [...state.matches, match],
            remaining: newRemaining
          });
        }
      }
    }
    if (!cand.length) break;
    cand.sort((a, b) => a.score - b.score);
    beam = cand.slice(0, beamWidth);
  }

  if (!beam.length) return [];
  beam.sort((a, b) => (b.matches.length - a.matches.length) || (a.score - b.score));
  return beam[0].matches;
}


// =============================================================================
// ENCHAINEMENT COMPLET DES ROTATIONS
// =============================================================================

/**
 * Moteur principal : génère l'ensemble du planning sur tous les tours demandés.
 * @param {Array<{matches:Array, benched:string[]}|undefined>} [frozenRounds] -
 *   tours déjà générés ET notés (au moins un score saisi) lors d'un appel
 *   précédent, à conserver TELS QUELS plutôt qu'à recalculer (indexé comme
 *   `rounds` : frozenRounds[r] pour le tour r, `undefined` si ce tour doit
 *   être (re)calculé normalement) — voir generateSession
 *   (state-and-groups.js), qui construit ce tableau à partir des tours dont
 *   au moins un match a un score enregistré. Sans ça, régénérer le planning
 *   (nouvelle graine, arrivée/départ d'un joueur...) rejoue toute la session
 *   depuis le tour 1 : la seed alimente le tirage aléatoire dès la 1re ligne
 *   de cette fonction, donc la moindre différence dans la liste de joueurs
 *   change la séquence de tirages pour TOUS les tours, y compris ceux déjà
 *   joués et notés.
 * @param {Object<string,number>} [levelsMap] - niveau (1-5) par joueur, voir
 *   levelGapPenalty. Entièrement optionnel : un joueur absent de cette table
 *   vaut 3 (neutre), donc tant que rien n'est renseigné ici le planning
 *   généré est rigoureusement identique à avant l'introduction de ce
 *   paramètre, quels que soient numCourts/numRounds/options.wBalance.
 * @param {{teammate: Map<string,number>, opponent: Map<string,number>}|null} [priorCounts] -
 *   mémoire des semaines précédentes (voir buildPriorCounts) : duos et
 *   oppositions déjà joués lors des dernières sessions, pondérés. Ces valeurs
 *   amorcent les compteurs utilisés pour NOTER les affiches (un duo qui a
 *   beaucoup joué ensemble récemment est moins choisi), mais ne sont pas
 *   comptées dans les statistiques renvoyées (diagnostics de la session).
 *   Absent ou vide : planning rigoureusement identique à avant.
 * @param {(done: number, total: number) => void} [onProgress] - appelé après
 *   chaque tour calculé (barre de progression, voir schedule-worker.js) ;
 *   sans effet sur le planning.
 */
function scheduleRotations(players, numCourts, numRounds, seedText, options, presenceMap, frozenRounds = [], levelsMap = {}, priorCounts = null, onProgress = null) {
  const rng = makeRng(seedText);
  players = players.map(p => p.trim()).filter(Boolean);
  if (players.length < 4) throw new Error("Il faut au moins 4 joueurs.");

  const lvl = p => ownValue(levelsMap, p) ?? 3;

  shuffleInPlace(players, rng);
  const benchQueue = [...players];

  // Amorcés avec la mémoire des semaines précédentes (voir priorCounts).
  const priorTeammate = priorCounts?.teammate instanceof Map ? priorCounts.teammate : new Map();
  const priorOpponent = priorCounts?.opponent instanceof Map ? priorCounts.opponent : new Map();
  const teammateCount = new Map(priorTeammate);
  const opponentCount = new Map(priorOpponent);
  const playsCount = new Map();
  const benchCount = new Map();
  const singlesCount = new Map();
  const singlesPairCounts = new Map();
  const benchPairCounts = new Map();

  const rounds = [];
  const benches = [];
  const absents = [];
  let lastBenched = new Set();
  let lastSingles = new Set();

  for (let r = 0; r < numRounds; r++) {
    const roundNumber = r + 1;

    const activePlayers = players.filter(p => {
      const pres = ownValue(presenceMap, p);
      if (!pres) return true;
      return roundNumber >= pres.start && roundNumber <= pres.end;
    });

    const inactivePlayers = players.filter(p => !activePlayers.includes(p));
    absents.push(inactivePlayers);

    const frozen = frozenRounds[r];
    if (frozen) {
      // Rejoue TEL QUEL un tour déjà généré et noté (voir doc ci-dessus) :
      // aucun recalcul des affiches/repos, seule la comptabilité (qui a
      // joué avec/contre qui, qui a été au banc) est mise à jour, pour que
      // les tours SUIVANTS (recalculés eux) en tiennent compte normalement.
      for (const match of frozen.matches) {
        const [t1, t2] = match;
        if (t1.length === 2 && t2.length === 2) {
          const [a, b] = t1;
          const [c, d] = t2;
          incCount(teammateCount, pairKey(a, b));
          incCount(teammateCount, pairKey(c, d));
          for (const x of [a, b]) {
            for (const y of [c, d]) incCount(opponentCount, pairKey(x, y));
          }
        } else if (t1.length === 1 && t2.length === 1) {
          incCount(opponentCount, pairKey(t1[0], t2[0]));
          incCount(singlesCount, t1[0]);
          incCount(singlesCount, t2[0]);
          incCount(singlesPairCounts, pairKey(t1[0], t2[0]));
          lastSingles = new Set([t1[0], t2[0]]);
        }
        for (const p of [...t1, ...t2]) {
          playsCount.set(p, (playsCount.get(p) ?? 0) + 1);
        }
      }

      // File d'attente du banc : reproduit la mutation shift+push de
      // pickBenchesByQueue pour les joueurs réellement mis au repos à ce
      // tour, sans rien redécider (déjà figé).
      for (const p of activePlayers) {
        if (!benchQueue.includes(p)) benchQueue.push(p);
      }
      for (const p of frozen.benched) {
        const idx = benchQueue.indexOf(p);
        if (idx !== -1) benchQueue.splice(idx, 1);
        benchQueue.push(p);
        benchCount.set(p, (benchCount.get(p) ?? 0) + 1);
      }
      for (let i = 0; i < frozen.benched.length; i++) {
        for (let j = i + 1; j < frozen.benched.length; j++) {
          incCount(benchPairCounts, pairKey(frozen.benched[i], frozen.benched[j]));
        }
      }
      lastBenched = new Set(frozen.benched);

      rounds.push(frozen.matches);
      benches.push(frozen.benched);
      if (onProgress) onProgress(r + 1, numRounds);
      continue;
    }

    let targetMatches = Math.min(numCourts, Math.floor(activePlayers.length / 4));
    let need = 4 * targetMatches;
    let benchesNeeded = activePlayers.length - need;

    let matches = [];
    let benched = [];

    // Cas spécifique : 6 joueurs et au moins 2 terrains -> 1 Double (4 j.) + 1 Simple (2 j.) = 0 personne sur le banc
    if (numCourts >= 2 && activePlayers.length === 6) {
      benchesNeeded = 0;
      benched = [];

      // Évaluation des 15 duos possibles en simple pour éviter le blocage en duos fixes
      const candidatePairs = [];
      for (let i = 0; i < activePlayers.length; i++) {
        for (let j = i + 1; j < activePlayers.length; j++) {
          candidatePairs.push([activePlayers[i], activePlayers[j]]);
        }
      }

      let bestPair = null;
      let minPairCost = Infinity;

      const shuffledPairs = shuffled(candidatePairs, rng);

      for (const [p1, p2] of shuffledPairs) {
        let cost = 0;

        // 1. Éviter le passage consécutif en simple (B2B) si activé
        if (options.avoidB2B) {
          if (lastSingles.has(p1)) cost += 1000;
          if (lastSingles.has(p2)) cost += 1000;
        }

        // 2. Équilibrer les passages globaux en simple pour chaque joueur
        const c1 = singlesCount.get(p1) ?? 0;
        const c2 = singlesCount.get(p2) ?? 0;
        cost += (c1 + c2) * 100;

        // 3. Pénaliser la répétition de la MÊME affiche de simple
        const pairRepeats = getCount(singlesPairCounts, pairKey(p1, p2));
        cost += pairRepeats * 500;

        // 4. Évaluer la qualité de la rencontre de double générée pour les 4 autres joueurs
        const doublesPlayers = activePlayers.filter(p => p !== p1 && p !== p2);
        const { score: doubleScore } = bestSplitForFour(
          doublesPlayers,
          teammateCount, opponentCount, playsCount,
          options.wT, options.wO, options.wP, options.squareRepeats, options.wBalance, levelsMap
        );
        cost += doubleScore;

        // 5. Équilibrer le niveau de l'affiche de simple elle-même (optionnel,
        // voir levelGapPenalty : sans niveau renseigné, lvl(p) vaut 3 pour
        // tout le monde et ce terme est toujours nul).
        if (options.wBalance) cost += options.wBalance * Math.abs(lvl(p1) - lvl(p2));

        if (cost < minPairCost) {
          minPairCost = cost;
          bestPair = [p1, p2];
        }
      }

      const singlesPlayers = bestPair;
      lastSingles = new Set(singlesPlayers);

      // Mettre à jour les compteurs spécifiques au simple
      incCount(singlesCount, singlesPlayers[0]);
      incCount(singlesCount, singlesPlayers[1]);
      incCount(singlesPairCounts, pairKey(singlesPlayers[0], singlesPlayers[1]));

      // Les 4 autres joueurs sont envoyés en double
      const doublesPlayers = activePlayers.filter(p => !singlesPlayers.includes(p));
      const doublesMatches = beamSearchRound(
        doublesPlayers, 1, teammateCount, opponentCount, playsCount,
        {
          wT: options.wT, wO: options.wO, wP: options.wP, wBalance: options.wBalance,
          beamWidth: options.beamWidth, partnerK: options.partnerK, squareRepeats: options.squareRepeats
        },
        rng, levelsMap
      );

      matches = [...doublesMatches, [[singlesPlayers[0]], [singlesPlayers[1]]]];
    } else {
      benched = options.benchVersion === 1
        ? pickBenchesByQueue(activePlayers, benchesNeeded, benchQueue, lastBenched, options.avoidB2B, benchPairCounts)
        : pickBenchesFair(activePlayers, benchesNeeded, benchQueue, lastBenched, options.avoidB2B, benchPairCounts, benchCount);
      let playing = activePlayers.filter(p => !benched.includes(p));

      matches = beamSearchRound(
        playing, targetMatches, teammateCount, opponentCount, playsCount,
        {
          wT: options.wT, wO: options.wO, wP: options.wP, wBalance: options.wBalance,
          beamWidth: options.beamWidth, partnerK: options.partnerK, squareRepeats: options.squareRepeats
        },
        rng, levelsMap
      );
    }

    const activeInMatch = new Set();
    for (const match of matches) {
      const [t1, t2] = match;

      if (t1.length === 2 && t2.length === 2) {
        const [a, b] = t1;
        const [c, d] = t2;

        incCount(teammateCount, pairKey(a, b));
        incCount(teammateCount, pairKey(c, d));

        for (const x of [a, b]) {
          for (const y of [c, d]) {
            incCount(opponentCount, pairKey(x, y));
          }
        }
      } else if (t1.length === 1 && t2.length === 1) {
        const a = t1[0];
        const b = t2[0];
        incCount(opponentCount, pairKey(a, b));
      }

      for (const p of [...t1, ...t2]) {
        playsCount.set(p, (playsCount.get(p) ?? 0) + 1);
        activeInMatch.add(p);
      }
    }

    for (const p of activePlayers) {
      if (!activeInMatch.has(p) && !benched.includes(p)) benched.push(p);
    }

    benched = [...new Set(benched)];
    benches.push(benched);

    for (const b of benched) {
      benchCount.set(b, (benchCount.get(b) ?? 0) + 1);
    }

    lastBenched = new Set(benched);
    rounds.push(matches);
    if (onProgress) onProgress(r + 1, numRounds);
  }

  return {
    rounds, benches, absents,
    stats: {
      teammateCount: withoutPrior(teammateCount, priorTeammate),
      opponentCount: withoutPrior(opponentCount, priorOpponent),
      playsCount, benchCount, singlesCount
    }
  };
}

// =============================================================================
// FORMATS « MONTANTE-DESCENDANTE » ET « MEXICANO »
// =============================================================================
// Contrairement au format équilibré (scheduleRotations), chaque tour dépend des
// résultats du tour précédent :
// - montante-descendante : les terrains sont classés (terrain 1 = le plus
//   haut) ; les gagnants d'un terrain montent d'un cran, les perdants
//   descendent (les gagnants du terrain 1 et les perdants du dernier restent),
//   puis les équipes sont reformées sur chaque terrain en évitant de rejouer
//   avec le même partenaire ;
// - mexicano : avant chaque tour, les joueurs sont classés par points marqués
//   (puis victoires, puis niveau) et regroupés par 4 dans cet ordre, le
//   meilleur groupe sur le terrain 1 ; dans chaque groupe, le 1er et le 4e
//   affrontent le 2e et le 3e.
// Les pauses suivent la même règle que le format équilibré (pickBenchesFair).
// Un tour dont un tour précédent n'a pas encore tous ses scores est calculé
// quand même, mais marqué provisoire (result.provisional[r]) : il changera
// avec les scores manquants. Les tours déjà commencés (au moins un score) sont
// passés en tours figés, comme pour scheduleRotations, et ne changent plus.

/** Formats de session : "equilibre" (scheduleRotations) ou dynamiques. */
function isDynamicFormat(format) {
  return format === "montante" || format === "mexicano";
}

/**
 * Parmi les 3 façons de former 2 équipes avec 4 joueurs, celle qui répète le
 * moins de partenaires déjà vus, à égalité dans l'ordre de préférence donné.
 */
function splitGroupOfFour(group, teammateCount, preferences) {
  let best = null;
  let bestRepeats = Infinity;
  for (const [i, j, k, l] of preferences) {
    const t1 = [group[i], group[j]];
    const t2 = [group[k], group[l]];
    const repeats = getCount(teammateCount, pairKey(t1[0], t1[1])) + getCount(teammateCount, pairKey(t2[0], t2[1]));
    if (repeats < bestRepeats) {
      best = [t1, t2];
      bestRepeats = repeats;
    }
  }
  return best;
}

/**
 * Planning d'une session en format montante-descendante ou mexicano. Mêmes
 * paramètres et même forme de résultat que scheduleRotations, plus
 * `scoresStore` (scores saisis, qui déterminent les tours suivants) et, dans
 * le résultat, `provisional` (un booléen par tour).
 * @param {"montante"|"mexicano"} format
 */
function scheduleDynamicFormat(format, players, numCourts, numRounds, seedText, options, presenceMap, frozenRounds = [], levelsMap = {}, scoresStore = {}) {
  players = players.map(p => p.trim()).filter(Boolean);
  if (players.length < 4) throw new Error("Il faut au moins 4 joueurs.");

  // Répartition préférée dans chaque groupe de 4 (indices dans le groupe) :
  // mexicano, 1er et 4e contre 2e et 3e ; montante-descendante, mélange des
  // joueurs montés et descendus. Les autres répartitions servent à éviter
  // de rejouer avec le même partenaire.
  const splits = format === "mexicano"
    ? [[0, 3, 1, 2], [0, 2, 1, 3], [0, 1, 2, 3]]
    : [[0, 2, 1, 3], [0, 3, 1, 2], [0, 1, 2, 3]];

  const lvl = p => ownValue(levelsMap, p) ?? 3;
  // Ordre de départ : niveau décroissant, égalités départagées par la graine.
  const seeded = seedOrderOf(players, seedText);
  const seedIndex = new Map(seeded.map((p, i) => [p, i]));
  let ladder = [...seeded].sort((a, b) => lvl(b) - lvl(a) || seedIndex.get(a) - seedIndex.get(b));

  const benchQueue = [...seeded];
  const teammateCount = new Map();
  const opponentCount = new Map();
  const playsCount = new Map();
  const benchCount = new Map();
  const benchPairCounts = new Map();
  const points = new Map();
  const wins = new Map();
  const scoredMatches = new Map();

  const rounds = [];
  const benches = [];
  const absents = [];
  const provisional = [];
  let lastBenched = new Set();
  let uncertain = false;

  const asScore = v => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 99 ? v : null);

  for (let r = 0; r < numRounds; r++) {
    const roundNumber = r + 1;
    const active = players.filter(p => {
      const pres = ownValue(presenceMap, p);
      return !pres || (roundNumber >= pres.start && roundNumber <= pres.end);
    });
    absents.push(players.filter(p => !active.includes(p)));

    let matches;
    let benched;
    const frozen = frozenRounds[r];
    // Un tour figé (commencé ou lancé) ne changera plus : jamais provisoire.
    provisional.push(uncertain && !frozen);
    if (frozen) {
      matches = frozen.matches;
      benched = frozen.benched;
      // Même mise à jour de la file des pauses que pickBenchesFair.
      for (const p of active) if (!benchQueue.includes(p)) benchQueue.push(p);
      for (const p of benched) {
        const idx = benchQueue.indexOf(p);
        if (idx !== -1) benchQueue.splice(idx, 1);
        benchQueue.push(p);
      }
      for (let i = 0; i < benched.length; i++) {
        for (let j = i + 1; j < benched.length; j++) incCount(benchPairCounts, pairKey(benched[i], benched[j]));
      }
    } else {
      const courts = Math.min(numCourts, Math.floor(active.length / 4));
      benched = pickBenchesFair(active, active.length - 4 * courts, benchQueue, lastBenched, options.avoidB2B, benchPairCounts, benchCount);
      const playing = active.filter(p => !benched.includes(p));
      let order;
      if (format === "mexicano") {
        order = mexicanoGroupOrder(playing.map(p => ({
          name: p, m: scoredMatches.get(p) ?? 0, pf: points.get(p) ?? 0, w: wins.get(p) ?? 0,
          level: lvl(p), seedIndex: seedIndex.get(p)
        })));
      } else {
        order = ladder.filter(p => playing.includes(p));
      }
      matches = [];
      for (let c = 0; c < courts; c++) {
        const group = order.slice(4 * c, 4 * c + 4);
        matches.push(splitGroupOfFour(group, teammateCount, splits));
      }
    }

    for (const [t1, t2] of matches) {
      if (t1.length === 2) incCount(teammateCount, pairKey(t1[0], t1[1]));
      if (t2.length === 2) incCount(teammateCount, pairKey(t2[0], t2[1]));
      for (const x of t1) for (const y of t2) incCount(opponentCount, pairKey(x, y));
      for (const p of [...t1, ...t2]) incCount(playsCount, p);
    }
    for (const p of benched) incCount(benchCount, p);
    lastBenched = new Set(benched);
    rounds.push(matches);
    benches.push(benched);

    // Résultats du tour : points et victoires (mexicano), montées et
    // descentes (montante-descendante). Sans score, ou à égalité, l'équipe 1
    // est comptée provisoirement comme gagnante.
    const results = matches.map((match, m) => {
      const sc = readMatchScore(scoresStore, r, m, match);
      const s1 = asScore(sc?.["1"]);
      const s2 = asScore(sc?.["2"]);
      if (s1 === null || s2 === null || s1 === s2) {
        uncertain = true;
        return { winners: match[0], losers: match[1] };
      }
      match[0].forEach(p => incCount(points, p, s1));
      match[1].forEach(p => incCount(points, p, s2));
      [...match[0], ...match[1]].forEach(p => incCount(scoredMatches, p));
      const team1Wins = s1 > s2;
      (team1Wins ? match[0] : match[1]).forEach(p => incCount(wins, p));
      return team1Wins ? { winners: match[0], losers: match[1] } : { winners: match[1], losers: match[0] };
    });

    if (format === "montante" && results.length) {
      // Nouveaux terrains : gagnants du terrain d'en dessous + perdants de
      // celui du dessus (terrain 1 : ses gagnants restent ; dernier : ses
      // perdants restent).
      const last = results.length - 1;
      const newOrder = [];
      results.forEach((_, c) => {
        const fromAbove = c === 0 ? results[0].winners : results[c - 1].losers;
        const fromBelow = c === last ? results[last].losers : results[c + 1].winners;
        newOrder.push(...fromAbove, ...fromBelow);
      });
      // Les joueurs qui n'ont pas joué gardent leur place dans l'échelle.
      const playingSet = new Set(newOrder);
      let k = 0;
      ladder = ladder.map(p => (playingSet.has(p) ? newOrder[k++] : p));
    }
  }

  return {
    rounds, benches, absents, provisional,
    stats: { teammateCount, opponentCount, playsCount, benchCount, singlesCount: new Map() }
  };
}

/**
 * Retire d'un compteur la part venant de la mémoire des semaines précédentes
 * (voir scheduleRotations, paramètre priorCounts) pour ne garder que ce qui a
 * été joué pendant la session : les comptes de session sont entiers, d'où
 * l'arrondi (la mémoire, pondérée, est fractionnaire).
 * @param {Map<string,number>} counts
 * @param {Map<string,number>} prior
 * @returns {Map<string,number>}
 */
function withoutPrior(counts, prior) {
  if (!prior.size) return counts;
  const out = new Map();
  for (const [k, v] of counts) {
    const own = Math.round(v - (prior.get(k) ?? 0));
    if (own > 0) out.set(k, own);
  }
  return out;
}

// =============================================================================
// MÉMOIRE ENTRE LES SESSIONS (semaines précédentes)
// =============================================================================

/**
 * Compte les duos et oppositions des tours joués d'une session (tours figés,
 * voir getFrozenRounds), sous une forme sérialisable (localStorage).
 * @param {Array<{matches: Array}>} playedRounds
 * @returns {{t: Object<string,number>, o: Object<string,number>}}
 */
function countSessionPairs(playedRounds) {
  const t = {};
  const o = {};
  const inc = (obj, k) => { obj[k] = (obj[k] ?? 0) + 1; };
  for (const round of playedRounds) {
    for (const [t1, t2] of round.matches) {
      if (t1.length === 2) inc(t, pairKey(t1[0], t1[1]));
      if (t2.length === 2) inc(t, pairKey(t2[0], t2[1]));
      for (const x of t1) for (const y of t2) inc(o, pairKey(x, y));
    }
  }
  return { t, o };
}

/**
 * Construit le paramètre priorCounts de scheduleRotations à partir de la
 * mémoire des sessions précédentes (la plus récente en premier), chacune
 * pondérée selon son ancienneté : 0.6 pour la dernière, puis 0.4, 0.25 et
 * 0.15 (au-delà, ignorée). Un duo déjà formé la semaine passée pèse donc
 * moins qu'une répétition au sein de la session elle-même (poids 1).
 * @param {Array<{t: Object<string,number>, o: Object<string,number>}>} sessions
 * @returns {{teammate: Map<string,number>, opponent: Map<string,number>}}
 */
function buildPriorCounts(sessions) {
  const teammate = new Map();
  const opponent = new Map();
  // Pas de const au niveau racine dans ce fichier (voir tests/algorithm.test.js).
  const weights = [0.6, 0.4, 0.25, 0.15];
  (sessions || []).slice(0, weights.length).forEach((s, i) => {
    const w = weights[i];
    for (const [k, v] of Object.entries(s?.t || {})) incCount(teammate, k, w * v);
    for (const [k, v] of Object.entries(s?.o || {})) incCount(opponent, k, w * v);
  });
  return { teammate, opponent };
}


