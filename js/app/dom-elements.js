"use strict"; // Chaque <script> classique a son propre mode strict : on le réactive dans chaque fichier.

// =============================================================================
// IHM & ELEMENTS DU DOM
// =============================================================================

const elwBalance = document.getElementById("wBalance");
const elPlayers = document.getElementById("players");
const elCourts = document.getElementById("courts");
const elRounds = document.getElementById("rounds");
const elSeed = document.getElementById("seed");
const elCourtNames = document.getElementById("courtNames");

const elwT = document.getElementById("wT");
const elwO = document.getElementById("wO");
const elwP = document.getElementById("wP");
const elBeamWidth = document.getElementById("beamWidth");
const elPartnerK = document.getElementById("partnerK");
const elSquare = document.getElementById("squareRepeats");
const elAvoidB2B = document.getElementById("avoidB2B");
const elSessionFormat = document.getElementById("sessionFormat");
const elSessionFormatHint = document.getElementById("sessionFormatHint");
const elPairMemory = document.getElementById("pairMemory");
const elPairMemoryInfo = document.getElementById("pairMemoryInfo");

const btnGenerate = document.getElementById("generate");
const btnCopy = document.getElementById("copy");
const btnCopyLink = document.getElementById("copyLink");
const btnSaveToHistory = document.getElementById("saveToHistory");
const btnNewSeed = document.getElementById("newSeed");
const btnNewSession = document.getElementById("newSessionBtn");

const elSchedule = document.getElementById("schedule");
const elSessionStepper = document.getElementById("sessionStepper");
const elDiag = document.getElementById("diagnostics");
const elDiagSection = document.getElementById("diagnosticsSection");
const elWarning = document.getElementById("warning");
const elError = document.getElementById("error");
const elMeta = document.getElementById("meta");

const elRankingSection = document.getElementById("rankingSection");
const elRankingTableBody = document.querySelector("#rankingTable tbody");
const elPodiumContainer = document.getElementById("podiumContainer");
const elBadgesContainer = document.getElementById("badgesContainer");
const btnExportPng = document.getElementById("exportRankingsPng");
const btnCopyRankingLink = document.getElementById("copyRankingLink");

const elHeatmapSection = document.getElementById("heatmapSection");
const elHeatmapContainer = document.getElementById("heatmapTableContainer");
const btnHmModeTeammates = document.getElementById("hmModeTeammates");
const btnHmModeOpponents = document.getElementById("hmModeOpponents");

const elAutosaveBadge = document.getElementById("autosaveBadge");
const elHistoryList = document.getElementById("historyList");
const btnClearHistory = document.getElementById("clearHistoryBtn");
const btnResetAll = document.getElementById("resetAllBtn");

const elPlayerGroupsList = document.getElementById("playerGroupsList");
const elNewGroupName = document.getElementById("newGroupName");
const btnSavePlayerGroup = document.getElementById("savePlayerGroupBtn");

// Les références DOM de la modale générique et du bouton de thème sont
// désormais dans js/shared/modal.js et js/shared/theme.js (modules partagés
// avec les autres pages du site, chargés avant celui-ci — voir index.html).

// Variables globales de mémoire
// Tables indexées par nom de joueur : sans prototype (Object.create(null)),
// pour qu'un joueur nommé "__proto__" ou "constructor" y soit une clé comme
// une autre. Même format JSON une fois sauvegardées.
window.__PB_SCORES__ = Object.create(null);
window.__PB_PRESENCE__ = Object.create(null);
// Niveau (1-5) par joueur, entièrement optionnel (voir levelGapPenalty dans
// algorithm.js) : un joueur absent de cette table compte comme niveau 3
// (neutre) et n'affecte donc jamais le planning tant qu'il n'est pas modifié
// explicitement via la section "Niveaux des Joueurs".
window.__PB_LEVELS__ = Object.create(null);
// Index (0-based) des tours repliés par l'ancienne interface (un bouton
// "Masquer" par tour). L'écran Jouer n'affiche plus qu'un tour à la fois et
// n'utilise plus cette liste, mais elle est conservée dans l'état sauvegardé
// ("hr") pour rester compatible avec les sessions et liens partagés existants.
window.__PB_HIDDEN_ROUNDS__ = [];
// Version de la sélection des joueurs en pause (voir pickBenchesFair dans
// algorithm.js) : 2 pour toute nouvelle session ; une session enregistrée
// avant son introduction (sans clé "bv") garde la version 1, pour que son
// planning, recalculé à chaque chargement, reste celui sur lequel ses
// scores ont été saisis.
window.__PB_BENCH_VERSION__ = 2;
// Planning enregistré avec la session chargée ({ r: tours, b: pauses }, voir
// savedPlanForState dans state-and-groups.js), rejoué tel quel au lieu d'être
// recalculé. null pour une nouvelle session.
window.__PB_SAVED_PLAN__ = null;
// Formats montante-descendante et mexicano : index (0-based) des tours lancés,
// dont les équipes ne changent plus (voir getDynamicFrozenRounds).
window.__PB_STARTED_ROUNDS__ = [];
let currentHeatmapMode = "teammates";

// Le câblage des steppers numériques (+/-) et des sliders est dans
// js/shared/ui-controls.js (module partagé avec les autres pages du site).

