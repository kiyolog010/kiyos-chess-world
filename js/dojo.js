/* ============================================================================
   Kiyo's Chess World — js/dojo.js
   Phase 7.3 + 7.4:
     - Mode 1: Pattern Loops (Timed repeat cycles of tactical sets)
     - Mode 2: Danger Sense (Safe vs Trap tactical radar + punish on board)
     - Mode 3: Win Closer (Convert practical +3.0 to +6.5 positions vs Stockfish
               with live Advantage Guard & throw detection)
     - Mode 4: Endgame Dojo (Master theoretical Win & Hold-Draw endgames
               against optimal Stockfish defense with technique tips & mastery)
   Exposes: window.KiyoDojo
   ============================================================================ */

(function () {
  'use strict';

  const ENGINE_PATH = 'engine/stockfish-19-lite-single.js';

  const STORAGE_LOOPS = 'kiyo_pattern_loops_v1';
  const STORAGE_DANGER = 'kiyo_danger_sense_v1';
  const STORAGE_CLOSER = 'kiyo_win_closer_v1';
  const STORAGE_ENDGAME = 'kiyo_endgame_dojo_v1';

  // 20 verified tactical patterns for Pattern Loops (10 / 15 / 20 puzzle sets)
  const LOOP_BANK = [
    { id: 'lp-01', title: 'Back-Rank Strike',         fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',                                 solution: ['d1d8'] },
    { id: 'lp-02', title: 'Arabian Mate',             fen: '6rk/2R4p/5N2/8/8/8/5PPP/6K1 w - - 0 1',                                 solution: ['c7h7'] },
    { id: 'lp-03', title: 'Diagonal Queen Fork',      fen: 'r3k3/2p2p1p/6p1/8/3Q4/8/PPP2PPP/6K1 w - - 0 1',                         solution: ['d4e4', 'e8f8', 'e4a8'] },
    { id: 'lp-04', title: 'Long-Diagonal Skewer',     fen: '7q/ppp2p1p/5k2/8/8/8/PPP2PPP/2B3K1 w - - 0 1',                          solution: ['c1b2', 'f6e6', 'b2h8'] },
    { id: 'lp-05', title: 'Royal Knight Fork',        fen: '4k2r/pp4pp/4qp2/1N6/8/8/PPP2PPP/5RK1 w k - 0 1',                        solution: ['b5c7', 'e8d7', 'c7e6'] },
    { id: 'lp-06', title: 'Absolute File Pin',        fen: '4k3/ppp1qppp/8/8/8/8/PPP2PPP/R4K2 w - - 0 1',                           solution: ['a1e1', 'e7e1', 'f1e1'] },
    { id: 'lp-07', title: 'Back-Rank Overload',       fen: '4r1k1/5ppp/8/8/1q6/8/3Q1PPP/4R1K1 b - - 0 1',                           solution: ['e8e1', 'd2e1', 'b4e1'] },
    { id: 'lp-08', title: 'Deflect the Defender',     fen: '4r1k1/3q1ppp/8/1Q6/8/8/5PPP/4R1K1 w - - 0 1',                           solution: ['e1e8', 'd7e8', 'b5e8'] },
    { id: 'lp-09', title: 'Remove the h7 Defender',   fen: 'r4rk1/ppp2ppp/2n2n2/6B1/8/3Q4/PPB2PPP/5RK1 w - - 0 1',                  solution: ['g5f6', 'g7f6', 'd3h7'] },
    { id: 'lp-10', title: 'Discovered Queen Win',     fen: 'r4rk1/ppp2ppp/8/3q4/8/3B4/PPP2PPP/3Q2K1 w - - 0 1',                     solution: ['d3h7', 'g8h7', 'd1d5'] },
    { id: 'lp-11', title: 'Kingside Knight Fork',     fen: '6k1/ppp2ppp/8/4n3/8/6P1/PPPQ1P1P/6K1 b - - 0 1',                        solution: ['e5f3', 'g1g2', 'f3d2'] },
    { id: 'lp-12', title: 'Endgame Rook Skewer',      fen: '4r3/ppp2ppp/8/4k3/8/8/PPP2PPP/R5K1 w - - 0 1',                          solution: ['a1e1', 'e5d6', 'e1e8'] },
    { id: 'lp-13', title: 'Attack the Pinned Knight', fen: '3r2k1/pppq1ppp/2p5/3n4/8/4P3/PPP2PPP/3R2K1 w - - 0 1',                  solution: ['e3e4', 'd7e7', 'e4d5'] },
    { id: 'lp-14', title: 'Opera Mate',               fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16',               solution: ['b3b8', 'd7b8', 'd1d8'] },
    { id: 'lp-15', title: 'Anastasia’s Mate',         fen: '5r1k/4Nppp/8/7Q/8/4R3/5PPP/6K1 w - - 0 1',                              solution: ['h5h7', 'h8h7', 'e3h3'] },
    { id: 'lp-16', title: 'Smothered Mate',           fen: 'r4r1k/6pp/7N/8/8/1Q6/5PPP/6K1 w - - 0 1',                               solution: ['b3g8', 'f8g8', 'h6f7'] },
    { id: 'lp-17', title: 'Boden’s Crisscross Mate',  fen: '2kr4/pp1p1ppp/2p5/8/5B2/2Q5/PPP2PPP/2K2B2 w - - 0 1',                   solution: ['c3c6', 'b7c6', 'f1a6'] },
    { id: 'lp-18', title: 'Damiano’s Rook Sac',       fen: '5rk1/5ppp/6P1/8/8/5Q2/6PP/7R w - - 0 1',                                solution: ['h1h8', 'g8h8', 'f3h3', 'h8g8', 'h3h7'] },
    { id: 'lp-19', title: 'Attraction Royal Fork',    fen: '5rk1/2q3pp/8/6N1/8/8/6PP/5RK1 w - - 0 1',                               solution: ['f1f8', 'g8f8', 'g5e6', 'f8e7', 'e6c7'] },
    { id: 'lp-20', title: 'Knight Underpromotion',    fen: '8/3q1P1k/6pp/8/8/8/6PP/6K1 w - - 0 1',                                  solution: ['f7f8n', 'h7g7', 'f8d7'] }
  ];

  // 12 verified Danger Sense positions (mix of Traps with refutations & Safe moves)
  const DANGER_BANK = [
    {
      id: 'ds-01',
      fen: '4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1',
      candidateUci: 'e8e2',
      candidateSan: 'Re2',
      isBlunder: true,
      refutationUci: 'd1d8',
      reason: 'Re2 abandons the 8th rank — Rd8# is immediate back-rank checkmate!'
    },
    {
      id: 'ds-02',
      fen: '4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1',
      candidateUci: 'g7g6',
      candidateSan: 'g6',
      isBlunder: false,
      refutationUci: null,
      reason: 'g6 creates luft for the king and keeps the 8th rank covered. Totally safe.'
    },
    {
      id: 'ds-03',
      fen: '4k2r/ppp2ppp/4q3/1N6/8/8/PPP2PPP/5RK1 b k - 0 1',
      candidateUci: 'a7a6',
      candidateSan: 'a6',
      isBlunder: true,
      refutationUci: 'b5c7',
      reason: 'a6 ignores c7 — Nxc7+ forks the king on e8 and queen on e6!'
    },
    {
      id: 'ds-04',
      fen: '4k2r/ppp2ppp/4q3/1N6/8/8/PPP2PPP/5RK1 b k - 0 1',
      candidateUci: 'e6c6',
      candidateSan: 'Qc6',
      isBlunder: false,
      refutationUci: null,
      reason: 'Qc6 steps off the fork square and directly defends c7. Completely safe.'
    },
    {
      id: 'ds-05',
      fen: 'r3k3/2p2p1p/6p1/8/3Q4/8/PPP2PPP/6K1 b - - 0 1',
      candidateUci: 'h7h5',
      candidateSan: 'h5',
      isBlunder: true,
      refutationUci: 'd4e4',
      reason: 'h5 leaves the e-file and a8 rook exposed — Qe4+ forks king and rook!'
    },
    {
      id: 'ds-06',
      fen: 'r3k3/2p2p1p/6p1/8/3Q4/8/PPP2PPP/6K1 b - - 0 1',
      candidateUci: 'a8d8',
      candidateSan: 'Rd8',
      isBlunder: false,
      refutationUci: null,
      reason: 'Rd8 activates the rook with tempo on White’s queen and prevents any fork.'
    },
    {
      id: 'ds-07',
      fen: '4k3/ppp2ppp/4q3/8/8/8/PPP2PPP/R4K2 b - - 0 1',
      candidateUci: 'e6e7',
      candidateSan: 'Qe7',
      isBlunder: true,
      refutationUci: 'a1e1',
      reason: 'Qe7 walks straight into an absolute pin — Re1 wins the queen!'
    },
    {
      id: 'ds-08',
      fen: '4k3/ppp2ppp/4q3/8/8/8/PPP2PPP/R4K2 b - - 0 1',
      candidateUci: 'e8d7',
      candidateSan: 'Kd7',
      isBlunder: false,
      refutationUci: null,
      reason: 'Kd7 steps off the e-file cleanly so Re1 no longer pins the queen.'
    },
    {
      id: 'ds-09',
      fen: 'r4rk1/ppp2ppp/2n5/8/8/3Q4/PPB2PPP/5RK1 b - - 0 1',
      candidateUci: 'c6b4',
      candidateSan: 'Nb4',
      isBlunder: true,
      refutationUci: 'd3h7',
      reason: 'Nb4 attacks the queen but ignores the battery — Qxh7# is checkmate!'
    },
    {
      id: 'ds-10',
      fen: 'r4rk1/ppp2ppp/2n5/8/8/3Q4/PPB2PPP/5RK1 b - - 0 1',
      candidateUci: 'g7g6',
      candidateSan: 'g6',
      isBlunder: false,
      refutationUci: null,
      reason: 'g6 shuts down the b1-h7 battery cleanly. No mate threat remains.'
    },
    {
      id: 'ds-11',
      fen: '7q/ppp2p1p/8/5k2/8/8/PPP2PPP/2B3K1 b - - 0 1',
      candidateUci: 'f5f6',
      candidateSan: 'Kf6',
      isBlunder: true,
      refutationUci: 'c1b2',
      reason: 'Kf6 steps onto the long diagonal — Bb2+ skewers the king and queen on h8!'
    },
    {
      id: 'ds-12',
      fen: '7q/ppp2p1p/8/5k2/8/8/PPP2PPP/2B3K1 b - - 0 1',
      candidateUci: 'f5e6',
      candidateSan: 'Ke6',
      isBlunder: false,
      refutationUci: null,
      reason: 'Ke6 keeps the king safely off the a1-h8 diagonal. No skewer available.'
    }
  ];

  // Phase 7.4: 8 verified practical Win Closer positions (+3.0 to +6.5)
  const WIN_CLOSER_BANK = [
    {
      id: 'wc-01',
      title: 'Clean Extra Knight',
      tag: 'Piece Up · ~+4.0',
      fen: 'r4rk1/pp1q1ppp/2pb1n2/4p3/2B1P3/2NP1N2/PPP2PPP/R2Q1RK1 w - - 0 13',
      plan: 'You are a full knight and pawn ahead. Trade pieces calmly, avoid hanging tactics, and simplify into an easy endgame.'
    },
    {
      id: 'wc-02',
      title: 'Exchange + Passed c-Pawn',
      tag: 'Exchange Up · ~+3.8',
      fen: '2r3k1/1p3ppp/4pn2/8/2P5/1P3P2/P4RPP/3R2K1 w - - 0 26',
      plan: 'Use both rooks on open files, activate your king toward the center, and push your queenside majority cleanly.'
    },
    {
      id: 'wc-03',
      title: 'Connected Passers in Rook Endgame',
      tag: '2 Pawns Up · ~+4.5',
      fen: '6k1/5ppp/r7/8/PP6/8/5PPP/R5K1 w - - 0 32',
      plan: 'Advance your a- and b-pawns with king and rook support while denying Black’s rook active counterplay from behind.'
    },
    {
      id: 'wc-04',
      title: 'Convert a Rook Up as Black',
      tag: 'Rook for Pawn · ~-4.5',
      fen: '2r2rk1/pp2qppp/3p1n2/4p3/4P3/3P1N2/PPP1QPPP/4R1K1 b - - 0 18',
      plan: 'Keep your king safe, open files for your extra rook, and offer queen or rook trades to kill all counterplay.'
    },
    {
      id: 'wc-05',
      title: 'Queen vs Rook & Bishop',
      tag: 'Imbalance · ~+3.6',
      fen: '3r2k1/pp3ppp/2b1p3/8/8/2PQ1P2/PP4PP/6K1 w - - 0 28',
      plan: 'Create double attacks on loose pawns and uncoordinated pieces. Avoid walking into fortress setups or skewers.'
    },
    {
      id: 'wc-06',
      title: 'Extra Bishop in Queen Middlegame',
      tag: 'Bishop Up · ~-3.6',
      fen: '2r3k1/pp2qppp/2nbp3/3p4/3P4/2N1P3/PP2QPPP/2R3K1 b - - 0 17',
      plan: 'Improve your minor pieces, contest the c-file, and look for favorable trades into a winning bishop-up endgame.'
    },
    {
      id: 'wc-07',
      title: 'Two Rooks vs Rook & Passers',
      tag: 'Stop Counterplay · ~+4.0',
      fen: '3r2k1/5ppp/4p3/pp6/8/4P3/5PPP/R2R2K1 w - - 0 30',
      plan: 'First neutralize Black’s a5/b5 passed pawns with your rooks — then mop them up without allowing back-rank tricks.'
    },
    {
      id: 'wc-08',
      title: 'Extra Bishop + Open e-File',
      tag: 'Piece Up · ~+4.2',
      fen: 'r4rk1/ppp2p1p/2n2qp1/3p4/3P2B1/2P2N2/PP3PPP/R2QR1K1 w - - 0 16',
      plan: 'Control the e-file, keep your king safe, and trade queens when you can transition into a clean winning endgame.'
    }
  ];

  // Phase 7.4: 13 essential theoretical Endgame Dojo drills (Win & Hold-Draw)
  const ENDGAME_BANK = [
    {
      id: 'eg-p1',
      category: 'pawn',
      title: 'Opposition & Key Squares',
      goal: 'win',
      fen: '8/4k3/8/8/4K3/4P3/8/8 w - - 0 1',
      tip: 'Do NOT push e4 first! Step forward with Ke5 to seize the opposition and outflank Black’s king to reach the 6th-rank key squares.'
    },
    {
      id: 'eg-p2',
      category: 'pawn',
      title: 'Outside Passed Pawn',
      goal: 'win',
      fen: '8/5p2/6p1/3k3p/P6P/3K2P1/8/8 w - - 0 1',
      tip: 'Push the a-pawn to lure Black’s king far away, then march your king straight into the kingside to clean up Black’s pawns.'
    },
    {
      id: 'eg-p3',
      category: 'pawn',
      title: '3 vs 3 Pawn Breakthrough',
      goal: 'win',
      fen: '8/ppp5/7k/PPP5/8/8/6K1/8 w - - 0 1',
      tip: 'Strike in the middle with b6! Whichever pawn captures, sacrifice the opposite wing pawn to sprint the third pawn straight to promotion.'
    },
    {
      id: 'eg-r1',
      category: 'rook',
      title: 'Lucena Position (Build the Bridge)',
      goal: 'win',
      fen: '3K4/3P2k1/8/8/8/8/1r6/4R3 w - - 0 1',
      tip: 'Lift your rook to the 4th rank (Re4!). Step your king out toward d5, and when Black checks from behind, block with Rd4 to queen!'
    },
    {
      id: 'eg-r2',
      category: 'rook',
      title: 'Philidor Defense (Hold the Draw)',
      goal: 'draw',
      holdMoves: 15,
      fen: '4k3/R7/8/4K3/4P3/8/8/1r6 b - - 0 1',
      tip: 'Put your rook on the 6th rank (Rb6!) to keep White’s king out. The instant White pushes e5, drop to the 1st rank (Rb1!) for endless checks from behind.'
    },
    {
      id: 'eg-r3',
      category: 'rook',
      title: 'Rook Cut-Off Conversion',
      goal: 'win',
      fen: '8/6k1/8/3K4/3P4/8/r7/5R2 w - - 0 1',
      tip: 'Keep Black’s king cut off on the kingside with your rook while marching your king and d-pawn up into a winning Lucena position.'
    },
    {
      id: 'eg-m1',
      category: 'mates',
      title: 'King & Queen vs King',
      goal: 'win',
      fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1',
      tip: 'Shrink the box around Black’s king using knight-jump distance with your queen, bring your king up, and watch carefully for stalemate!'
    },
    {
      id: 'eg-m2',
      category: 'mates',
      title: 'King & Rook vs King',
      goal: 'win',
      fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
      tip: 'Cut off the enemy king in a shrinking box, use waiting moves with your rook to force opposition, and deliver mate on the edge.'
    },
    {
      id: 'eg-m3',
      category: 'mates',
      title: 'Two Bishops Checkmate',
      goal: 'win',
      fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1',
      tip: 'Place your bishops side-by-side to slice the board in half, walk your king up, force Black to the edge, and herd them into a corner.'
    },
    {
      id: 'eg-m4',
      category: 'mates',
      title: 'Bishop & Knight Checkmate',
      goal: 'win',
      fen: '8/8/8/4k3/8/8/8/2B1K1N1 w - - 0 1',
      tip: 'Your bishop is dark-squared — drive Black’s king to the edge first, then use the W-maneuver with your knight to push them into a1 or h8.'
    },
    {
      id: 'eg-h1',
      category: 'minor',
      title: 'Queen vs Rook',
      goal: 'win',
      fen: '8/8/4k3/4r3/8/3K4/3Q4/8 w - - 0 1',
      tip: 'Force Black’s king and rook to the edge with zugzwang. Once the rook separates from its king, use queen checks to fork and win it.'
    },
    {
      id: 'eg-h2',
      category: 'minor',
      title: 'Queen vs 7th-Rank Center Pawn',
      goal: 'win',
      fen: '8/7Q/K7/8/8/8/3kp3/8 w - - 0 1',
      tip: 'Give staircase checks to force Black’s king onto e1 in front of the pawn — each time they block their own pawn, step your king closer!'
    },
    {
      id: 'eg-h3',
      category: 'minor',
      title: 'Wrong-Colored Bishop Fortress',
      goal: 'draw',
      holdMoves: 12,
      fen: '6k1/8/5K2/5B1P/8/8/8/8 b - - 0 1',
      tip: 'The h8 corner is dark, while White’s bishop is light-squared! Simply tuck your king into h8 and shuffle between h8 and g8 for an unbreakable draw.'
    },
    {
      id: 'eg-h4',
      category: 'minor',
      title: 'Two Connected 6th-Rank Pawns vs Rook',
      goal: 'win',
      fen: '3r4/7k/4PP2/4K3/8/8/8/8 w - - 0 1',
      tip: 'Two connected passers on the 6th rank crush a rook! Push e7 or f7 carefully, shield checks with your king, and force promotion.'
    }
  ];

  // ---- Shared Dojo State ----
  let activeMode = null; // null | 'loops' | 'danger' | 'closer' | 'endgame'
  let savedEngineWasPaused = false;
  let savedLiveBadgesWasOn = true;
  let timerInterval = null;
  let replyTimer = null;
  let suppressPosHandler = false;
  let boardListenerBound = false;

  // Dedicated Stockfish Worker (lazy-initialized for Win Closer & Endgame Dojo)
  let dojoWorker = null;
  let dojoWorkerReady = false;
  let dojoWorkerInitPromise = null;
  let dojoWorkerQueue = Promise.resolve();
  let activeSearchAbort = null;

  // Pattern Loops State
  let loopState = {
    setSize: 10,
    cycle: 1,
    index: 0,
    solvedInCycle: 0,
    elapsedMs: 0,
    history: []
  };
  let loopRunStartAt = 0;
  let loopStepIdx = 0;
  let loopMissedCurrent = false;
  let loopWaitingReply = false;
  let loopCycleDone = false;

  // Danger Sense State
  let dangerStats = {
    total: 0,
    correct: 0,
    streak: 0,
    bestStreak: 0
  };
  let dangerItem = null;
  let dangerPhase = 'judge'; // 'judge' | 'punish' | 'done'
  let lastDangerId = null;

  // Win Closer State
  let closerStats = {
    converted: 0,
    streak: 0,
    completedIds: []
  };
  let closerElo = 1800; // 1400 | 1800 | 2200 | 0 (Max)
  let closerItem = null;
  let closerPlayerColor = 'w';
  let closerBotColor = 'b';
  let closerMoveCount = 0;
  let closerLastPly = 0;
  let closerThinking = false;
  let closerDone = false;
  let closerReqId = 0;
  let closerGuardState = 'ready'; // 'ready' | 'crushing' | 'solid' | 'warning' | 'thrown'
  let closerCanClaimWin = false;

  // Endgame Dojo State
  let endgameStats = {
    masteredIds: [],
    completedRuns: 0,
    streak: 0
  };
  let endgameCategory = 'all'; // 'all' | 'pawn' | 'rook' | 'mates' | 'minor'
  let endgameDefenseElo = 0;   // 0 (Optimal Max) | 2200 | 1700
  let endgameItem = null;
  let endgamePlayerColor = 'w';
  let endgameBotColor = 'b';
  let endgameMoveCount = 0;
  let endgameLastPly = 0;
  let endgameThinking = false;
  let endgameDone = false;
  let endgameReqId = 0;
  let endgameShowTip = true;
  let endgameLastEval = null;

  // ---- Storage ----

  function loadStorage() {
    try {
      const rawL = localStorage.getItem(STORAGE_LOOPS);
      if (rawL) {
        const p = JSON.parse(rawL);
        if (p && typeof p === 'object') {
          loopState = {
            setSize: [10, 15, 20].includes(Number(p.setSize)) ? Number(p.setSize) : 10,
            cycle: Math.max(1, Number(p.cycle) || 1),
            index: Math.max(0, Number(p.index) || 0),
            solvedInCycle: Math.max(0, Number(p.solvedInCycle) || 0),
            elapsedMs: Math.max(0, Number(p.elapsedMs) || 0),
            history: Array.isArray(p.history) ? p.history.slice(-6) : []
          };
        }
      }
    } catch (_) {}

    try {
      const rawD = localStorage.getItem(STORAGE_DANGER);
      if (rawD) {
        const p = JSON.parse(rawD);
        if (p && typeof p === 'object') {
          dangerStats = {
            total: Number(p.total) || 0,
            correct: Number(p.correct) || 0,
            streak: Number(p.streak) || 0,
            bestStreak: Number(p.bestStreak) || 0
          };
        }
      }
    } catch (_) {}

    try {
      const rawC = localStorage.getItem(STORAGE_CLOSER);
      if (rawC) {
        const p = JSON.parse(rawC);
        if (p && typeof p === 'object') {
          closerStats = {
            converted: Number(p.converted) || 0,
            streak: Number(p.streak) || 0,
            completedIds: Array.isArray(p.completedIds) ? p.completedIds : []
          };
        }
      }
    } catch (_) {}

    try {
      const rawE = localStorage.getItem(STORAGE_ENDGAME);
      if (rawE) {
        const p = JSON.parse(rawE);
        if (p && typeof p === 'object') {
          endgameStats = {
            masteredIds: Array.isArray(p.masteredIds) ? p.masteredIds : [],
            completedRuns: Number(p.completedRuns) || 0,
            streak: Number(p.streak) || 0
          };
        }
      }
    } catch (_) {}
  }

  function saveLoopState() {
    try { localStorage.setItem(STORAGE_LOOPS, JSON.stringify(loopState)); } catch (_) {}
  }

  function saveDangerStats() {
    try { localStorage.setItem(STORAGE_DANGER, JSON.stringify(dangerStats)); } catch (_) {}
  }

  function saveCloserStats() {
    try { localStorage.setItem(STORAGE_CLOSER, JSON.stringify(closerStats)); } catch (_) {}
  }

  function saveEndgameStats() {
    try { localStorage.setItem(STORAGE_ENDGAME, JSON.stringify(endgameStats)); } catch (_) {}
  }

  function formatDuration(ms) {
    const secs = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getLiveFen() {
    if (!window.KiyoBoard) return '';
    if (typeof window.KiyoBoard.getLiveFen === 'function') {
      return window.KiyoBoard.getLiveFen();
    }
    return window.KiyoBoard.getFen();
  }

  // ---- Dedicated Dojo Stockfish 19 Worker ----

  function abortDojoSearch() {
    if (activeSearchAbort) {
      try { activeSearchAbort(); } catch (_) {}
      activeSearchAbort = null;
    }
  }

  function terminateDojoWorker() {
    abortDojoSearch();
    if (dojoWorker) {
      try { dojoWorker.terminate(); } catch (_) {}
      dojoWorker = null;
    }
    dojoWorkerReady = false;
    dojoWorkerInitPromise = null;
  }

  function ensureDojoWorker() {
    if (dojoWorker && dojoWorkerReady) return Promise.resolve(dojoWorker);
    if (dojoWorkerInitPromise) return dojoWorkerInitPromise;

    dojoWorkerInitPromise = new Promise((resolve, reject) => {
      let w;
      try {
        w = new Worker(ENGINE_PATH);
      } catch (err) {
        dojoWorkerInitPromise = null;
        reject(new Error('Could not start Stockfish Dojo worker.'));
        return;
      }

      let stage = 'uci';
      const timer = setTimeout(() => {
        try { w.terminate(); } catch (_) {}
        dojoWorkerInitPromise = null;
        reject(new Error('Stockfish Dojo engine timed out.'));
      }, 15000);

      w.onerror = (err) => {
        clearTimeout(timer);
        try { w.terminate(); } catch (_) {}
        dojoWorkerInitPromise = null;
        reject(new Error(err.message || 'Stockfish Dojo worker error.'));
      };

      w.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data || '');
        if (stage === 'uci' && line.includes('uciok')) {
          stage = 'ready';
          w.postMessage('setoption name Threads value 1');
          w.postMessage('setoption name Hash value 16');
          w.postMessage('setoption name MultiPV value 1');
          w.postMessage('isready');
        } else if (stage === 'ready' && line.includes('readyok')) {
          clearTimeout(timer);
          w.onmessage = null;
          dojoWorker = w;
          dojoWorkerReady = true;
          resolve(w);
        }
      };

      w.postMessage('uci');
    });

    return dojoWorkerInitPromise;
  }

  function waitDojoReady(w) {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          w.onmessage = null;
          resolve();
        }
      }, 3500);

      w.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data || '');
        if (line.includes('readyok') && !done) {
          done = true;
          clearTimeout(timer);
          w.onmessage = null;
          resolve();
        }
      };
      w.postMessage('isready');
    });
  }

  function runDojoWorkerTask(fn) {
    const task = dojoWorkerQueue.then(async () => {
      const w = await ensureDojoWorker();
      return fn(w);
    });
    dojoWorkerQueue = task.catch(() => {});
    return task;
  }

  function configureDojoStrength(w, eloOrZero) {
    if (!eloOrZero || eloOrZero <= 0) {
      w.postMessage('setoption name UCI_LimitStrength value false');
      w.postMessage('setoption name Skill Level value 20');
    } else if (eloOrZero >= 1320) {
      w.postMessage('setoption name UCI_LimitStrength value true');
      w.postMessage(`setoption name UCI_Elo value ${Math.min(2850, eloOrZero)}`);
    } else {
      w.postMessage('setoption name UCI_LimitStrength value false');
      w.postMessage('setoption name Skill Level value 3');
    }
  }

  function searchOnDojoWorker(w, fen, goCmd) {
    return new Promise((resolve) => {
      const turn = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
      const flipSign = turn === 'b' ? -1 : 1;

      let settled = false;
      let aborted = false;
      let bestEval = { type: 'cp', value: 0 };
      let bestPvUci = '';

      const safetyTimer = setTimeout(() => {
        if (!settled) {
          try { w.postMessage('stop'); } catch (_) {}
        }
      }, 9000);

      activeSearchAbort = () => {
        aborted = true;
        if (!settled) {
          try { w.postMessage('stop'); } catch (_) {}
        }
      };

      function finish(bestmoveUci) {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        activeSearchAbort = null;
        w.onmessage = null;
        if (aborted) {
          resolve(null);
          return;
        }
        resolve({
          bestUci: bestmoveUci && bestmoveUci !== '(none)' ? bestmoveUci : bestPvUci,
          eval: bestEval // Always normalized to White POV
        });
      }

      w.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data || '');
        if (line.startsWith('info ') && line.includes(' score ')) {
          if (line.includes('upperbound') || line.includes('lowerbound')) return;
          const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
          const pvMatch = line.match(/\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/);
          if (scoreMatch) {
            bestEval = {
              type: scoreMatch[1],
              value: parseInt(scoreMatch[2], 10) * flipSign
            };
          }
          if (pvMatch) bestPvUci = pvMatch[1];
        } else if (line.startsWith('bestmove')) {
          const parts = line.split(/\s+/);
          finish(parts[1] || '');
        }
      };

      w.postMessage(`position fen ${fen}`);
      w.postMessage(goCmd);
    });
  }

  function evalForSide(ev, color) {
    if (!ev) return { type: 'cp', value: 0 };
    const sign = color === 'w' ? 1 : -1;
    return { type: ev.type, value: (ev.value || 0) * sign };
  }

  // ---- Blind Mode & Panel Shell ----

  function ensureDojoPanel() {
    let panel = document.getElementById('dojo-panel');
    if (panel) return panel;

    const sidePanel = document.querySelector('.side-panel');
    if (!sidePanel) return null;

    panel = document.createElement('div');
    panel.id = 'dojo-panel';
    panel.className = 'card dojo-card';
    panel.hidden = true;
    sidePanel.prepend(panel);
    return panel;
  }

  function bindBoardPositionListener(attempts = 0) {
    if (boardListenerBound) return;
    if (window.KiyoBoard && typeof window.KiyoBoard.onPositionChange === 'function') {
      boardListenerBound = true;
      window.KiyoBoard.onPositionChange(onBoardPositionChange);
      return;
    }
    if (attempts < 80) {
      setTimeout(() => bindBoardPositionListener(attempts + 1), 50);
    }
  }

  function enterDojoMode(modeName) {
    if (window.KiyoTrainer && typeof window.KiyoTrainer.getMode === 'function' && window.KiyoTrainer.getMode() !== 'idle') {
      window.KiyoTrainer.stop();
    }
    if (window.KiyoPuzzles && typeof window.KiyoPuzzles.isActive === 'function' && window.KiyoPuzzles.isActive()) {
      window.KiyoPuzzles.exit(false);
    }

    if (!activeMode) {
      savedEngineWasPaused =
        window.KiyoEngine && typeof window.KiyoEngine.isPaused === 'function'
          ? window.KiyoEngine.isPaused()
          : false;
      savedLiveBadgesWasOn =
        window.KiyoReview && typeof window.KiyoReview.isLiveEnabled === 'function'
          ? window.KiyoReview.isLiveEnabled()
          : true;
    }

    stopLoopTimer();
    clearTimeout(replyTimer);
    abortDojoSearch();
    closerReqId++;
    endgameReqId++;
    closerThinking = false;
    endgameThinking = false;

    activeMode = modeName;
    document.body.classList.add('kiyo-training-blind', 'kiyo-dojo-mode');

    if (window.KiyoEngine && typeof window.KiyoEngine.pause === 'function') {
      window.KiyoEngine.pause();
    }
    if (window.KiyoReview && typeof window.KiyoReview.setLiveEnabled === 'function') {
      window.KiyoReview.setLiveEnabled(false);
    }

    const panel = ensureDojoPanel();
    if (panel) panel.hidden = false;

    if (window.KiyoDashboard && typeof window.KiyoDashboard.openView === 'function') {
      window.KiyoDashboard.openView('board', { keepDojoMode: true });
    }

    bindBoardPositionListener();
  }

  function exit() {
    if (!activeMode) return;
    if (activeMode === 'loops' && loopRunStartAt > 0 && !loopCycleDone) {
      loopState.elapsedMs += Date.now() - loopRunStartAt;
      loopRunStartAt = 0;
      saveLoopState();
    }

    activeMode = null;
    stopLoopTimer();
    clearTimeout(replyTimer);
    abortDojoSearch();
    closerReqId++;
    endgameReqId++;
    closerThinking = false;
    endgameThinking = false;

    document.body.classList.remove('kiyo-training-blind', 'kiyo-dojo-mode');

    const panel = document.getElementById('dojo-panel');
    if (panel) panel.hidden = true;

    if (window.KiyoBoard) {
      window.KiyoBoard.setBeforeMoveHook(null);
      window.KiyoBoard.setNavigationHook(null);
      window.KiyoBoard.setHintSquare(null);
      window.KiyoBoard.setArrows([]);
      window.KiyoBoard.setPremoveEnabled(false);
      window.KiyoBoard.setInteractive(true, null);
    }

    if (window.KiyoEngine && typeof window.KiyoEngine.resume === 'function' && !savedEngineWasPaused) {
      window.KiyoEngine.resume();
    }
    if (window.KiyoReview && typeof window.KiyoReview.setLiveEnabled === 'function' && savedLiveBadgesWasOn) {
      window.KiyoReview.setLiveEnabled(true);
    }
  }

  function setDojoFeedback(msg, type = 'info') {
    const el = document.getElementById('dojo-feedback');
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = '';
      el.dataset.type = '';
      return;
    }
    el.hidden = false;
    el.dataset.type = type;
    el.textContent = msg;
  }

  // ---- Shared Position Listener for Stockfish Dojo Modes ----

  function onBoardPositionChange(payload) {
    if (suppressPosHandler) return;
    if (activeMode !== 'closer' && activeMode !== 'endgame') return;

    if (payload.reason === 'reset') {
      if (activeMode === 'closer' && closerItem) loadCloserScenario(closerItem);
      if (activeMode === 'endgame' && endgameItem) loadEndgameScenario(endgameItem);
      return;
    }

    if (payload.reason === 'move') {
      if (activeMode === 'closer') {
        if (closerDone || closerThinking) return;
        if (payload.totalPlies <= closerLastPly) return;
        const lastMv = payload.history && payload.history[payload.totalPlies - 1];
        closerLastPly = payload.totalPlies;
        if (lastMv && lastMv.color === closerPlayerColor) {
          onCloserPlayerMove();
        }
      } else if (activeMode === 'endgame') {
        if (endgameDone || endgameThinking) return;
        if (payload.totalPlies <= endgameLastPly) return;
        const lastMv = payload.history && payload.history[payload.totalPlies - 1];
        endgameLastPly = payload.totalPlies;
        if (lastMv && lastMv.color === endgamePlayerColor) {
          onEndgamePlayerMove();
        }
      }
    }
  }

  // ============================================================================
  // MODE 1: PATTERN LOOPS (Timed Repeat Cycles)
  // ============================================================================

  function stopLoopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function startLoopTimer() {
    stopLoopTimer();
    loopRunStartAt = Date.now();
    timerInterval = setInterval(() => {
      const el = document.getElementById('dojo-loop-timer');
      if (el && activeMode === 'loops' && !loopCycleDone) {
        el.textContent = formatDuration(loopState.elapsedMs + (Date.now() - loopRunStartAt));
      }
    }, 250);
  }

  function renderPatternLoopsPanel() {
    const panel = ensureDojoPanel();
    if (!panel) return;

    const total = loopState.setSize;
    const doneBoxes = Math.min(total, loopState.index);
    const pipsHtml = Array.from({ length: total }, (_, i) =>
      `<span class="dojo-pip${i < doneBoxes ? ' is-filled' : i === doneBoxes && !loopCycleDone ? ' is-current' : ''}"></span>`
    ).join('');

    const historyHtml = loopState.history.length
      ? `<div class="dojo-history-list">${loopState.history
          .slice(-3)
          .reverse()
          .map(
            (h) =>
              `<div class="dojo-hist-row"><span>Cycle ${h.cycle} (${h.setSize})</span><strong>${formatDuration(h.elapsedMs)} · ${h.acc}%</strong></div>`
          )
          .join('')}</div>`
      : '';

    panel.innerHTML = `
      <div class="pz-header">
        <div class="pz-title-group">
          <span class="pz-badge">DOJO</span>
          <h2>Pattern Loops</h2>
        </div>
        <button type="button" id="dojo-exit-btn" class="btn-tiny">Exit</button>
      </div>

      <div class="pz-stats-bar">
        <div class="pz-stat">
          <span class="pz-stat-label">Cycle</span>
          <span class="pz-stat-val">#${loopState.cycle}</span>
        </div>
        <div class="pz-stat">
          <span class="pz-stat-label">Progress</span>
          <span class="pz-stat-val">${doneBoxes}/${total}</span>
        </div>
        <div class="pz-stat">
          <span class="pz-stat-label">Time</span>
          <span class="pz-stat-val" id="dojo-loop-timer">${formatDuration(loopState.elapsedMs)}</span>
        </div>
      </div>

      <div class="dojo-size-row">
        <span class="dojo-size-label">Set Size:</span>
        ${[10, 15, 20]
          .map(
            (n) =>
              `<button type="button" class="pz-theme-pill${loopState.setSize === n ? ' is-active' : ''}" data-loop-size="${n}">${n} Patterns</button>`
          )
          .join('')}
      </div>

      <div class="dojo-pip-track">${pipsHtml}</div>

      <div class="pz-mission-box" id="dojo-loop-mission"></div>

      <div id="dojo-feedback" class="kiyo-import-status" hidden></div>

      <div class="pz-actions-row">
        <button type="button" id="dojo-loop-hint" class="btn-tiny">💡 Hint</button>
        <button type="button" id="dojo-loop-skip" class="btn-tiny">Skip ▶</button>
        <button type="button" id="dojo-loop-reset" class="btn-tiny">Reset Cycle</button>
      </div>

      ${historyHtml}
    `;

    document.getElementById('dojo-exit-btn').addEventListener('click', exit);
    document.getElementById('dojo-loop-hint').addEventListener('click', showLoopHint);
    document.getElementById('dojo-loop-skip').addEventListener('click', () => {
      if (loopCycleDone) return;
      loopMissedCurrent = true;
      advanceLoopPuzzle();
    });
    document.getElementById('dojo-loop-reset').addEventListener('click', () => {
      loopState.index = 0;
      loopState.solvedInCycle = 0;
      loopState.elapsedMs = 0;
      loopCycleDone = false;
      saveLoopState();
      openPatternLoops();
    });

    panel.querySelectorAll('[data-loop-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSize = Number(btn.dataset.loopSize);
        if (nextSize === loopState.setSize) return;
        loopState.setSize = nextSize;
        loopState.cycle = 1;
        loopState.index = 0;
        loopState.solvedInCycle = 0;
        loopState.elapsedMs = 0;
        loopCycleDone = false;
        saveLoopState();
        openPatternLoops();
      });
    });
  }

  function loadCurrentLoopPuzzle() {
    if (!window.KiyoBoard) return;
    if (loopState.index >= loopState.setSize) {
      finishLoopCycle();
      return;
    }

    const item = LOOP_BANK[loopState.index];
    loopStepIdx = 0;
    loopMissedCurrent = false;
    loopWaitingReply = false;
    loopCycleDone = false;

    const solverColor = (item.fen.split(/\s+/)[1] || 'w') === 'b' ? 'b' : 'w';
    const mission = document.getElementById('dojo-loop-mission');
    if (mission) {
      mission.innerHTML = `
        <div class="pz-mission-top">
          <span class="kiyo-color-dot ${solverColor === 'w' ? 'kiyo-dot-white' : 'kiyo-dot-black'}"></span>
          <strong>${solverColor === 'w' ? 'White to move' : 'Black to move'}</strong>
          <span class="pz-rating-pill">#${loopState.index + 1}</span>
        </div>
        <div class="pz-puzzle-title">${escapeHtml(item.title)}</div>
        <div class="pz-meta-tag">Repeat fast to lock the motif into muscle memory.</div>
      `;
    }

    setDojoFeedback('', 'info');
    window.KiyoBoard.setBeforeMoveHook(null);
    window.KiyoBoard.setNavigationHook(null);
    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setArrows([]);
    window.KiyoBoard.setFlipped(solverColor === 'b');
    window.KiyoBoard.loadFen(item.fen);
    window.KiyoBoard.setInteractive(true, solverColor);
    window.KiyoBoard.setBeforeMoveHook((attempt) => handleLoopAttempt(attempt, item, solverColor));
  }

  function handleLoopAttempt(attempt, item, solverColor) {
    if (activeMode !== 'loops' || loopWaitingReply || loopCycleDone) return false;

    const expected = item.solution[loopStepIdx];
    const uci = `${attempt.from}${attempt.to}${attempt.promotion || ''}`;

    let isAltMate = false;
    if (uci !== expected && typeof window.Chess === 'function') {
      try {
        const g = new window.Chess(attempt.fenBefore);
        const mv = g.move({ from: attempt.from, to: attempt.to, promotion: attempt.promotion });
        if (mv && g.isCheckmate()) isAltMate = true;
      } catch (_) {}
    }

    if (uci !== expected && !isAltMate) {
      loopMissedCurrent = true;
      if (window.KiyoSound) window.KiyoSound.play('check');
      setDojoFeedback('Not quite — spot the tactical pattern and try again!', 'error');
      return false;
    }

    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setArrows([]);

    if (isAltMate || loopStepIdx + 1 >= item.solution.length) {
      if (!loopMissedCurrent) loopState.solvedInCycle++;
      window.KiyoBoard.setBeforeMoveHook(null);
      window.KiyoBoard.setInteractive(false, null);
      setDojoFeedback('Clean! Loading next pattern…', 'success');
      replyTimer = setTimeout(advanceLoopPuzzle, 360);
      return true;
    }

    loopStepIdx++;
    const replyUci = item.solution[loopStepIdx];
    loopWaitingReply = true;
    window.KiyoBoard.setInteractive(false, null);

    replyTimer = setTimeout(() => {
      if (activeMode !== 'loops') return;
      loopWaitingReply = false;
      if (replyUci && replyUci.length >= 4) {
        window.KiyoBoard.makeMove(replyUci.slice(0, 2), replyUci.slice(2, 4), replyUci[4], {
          silentHook: true,
          skipAnim: false
        });
      }
      loopStepIdx++;
      if (loopStepIdx >= item.solution.length) {
        if (!loopMissedCurrent) loopState.solvedInCycle++;
        advanceLoopPuzzle();
      } else {
        window.KiyoBoard.setInteractive(true, solverColor);
      }
    }, 300);

    return true;
  }

  function advanceLoopPuzzle() {
    if (loopRunStartAt > 0) {
      loopState.elapsedMs += Date.now() - loopRunStartAt;
      loopRunStartAt = Date.now();
    }
    loopState.index++;
    saveLoopState();

    if (window.KiyoDashboard && typeof window.KiyoDashboard.refreshHome === 'function') {
      window.KiyoDashboard.refreshHome();
    }

    if (loopState.index >= loopState.setSize) {
      finishLoopCycle();
    } else {
      renderPatternLoopsPanel();
      loadCurrentLoopPuzzle();
    }
  }

  function finishLoopCycle() {
    loopCycleDone = true;
    stopLoopTimer();
    const totalMs = loopState.elapsedMs;
    const acc = Math.round((loopState.solvedInCycle / loopState.setSize) * 100);

    loopState.history.push({
      cycle: loopState.cycle,
      setSize: loopState.setSize,
      elapsedMs: totalMs,
      acc
    });
    if (loopState.history.length > 6) loopState.history.shift();
    saveLoopState();

    if (window.KiyoDashboard && typeof window.KiyoDashboard.recordActivity === 'function') {
      window.KiyoDashboard.recordActivity('pattern-loops');
    }

    renderPatternLoopsPanel();
    const mission = document.getElementById('dojo-loop-mission');
    if (mission) {
      mission.innerHTML = `
        <div class="pz-puzzle-title">Cycle #${loopState.cycle} Complete!</div>
        <div class="pz-meta-tag">Finished ${loopState.setSize} patterns in <strong>${formatDuration(totalMs)}</strong> (${acc}% first-try accuracy).</div>
        <button type="button" id="dojo-next-cycle-btn" class="rv-btn-primary" style="margin-top:8px;width:100%;">Start Cycle #${loopState.cycle + 1} (Beat Your Time!) ▶</button>
      `;
      document.getElementById('dojo-next-cycle-btn').addEventListener('click', () => {
        loopState.cycle++;
        loopState.index = 0;
        loopState.solvedInCycle = 0;
        loopState.elapsedMs = 0;
        loopCycleDone = false;
        saveLoopState();
        openPatternLoops();
      });
    }
    setDojoFeedback(`Awesome run! Start Cycle #${loopState.cycle + 1} to shave seconds off your time.`, 'success');
  }

  function showLoopHint() {
    if (activeMode !== 'loops' || loopCycleDone || loopWaitingReply) return;
    const item = LOOP_BANK[loopState.index];
    if (!item) return;
    const u = item.solution[loopStepIdx];
    if (!u || u.length < 4) return;
    loopMissedCurrent = true;
    window.KiyoBoard.setHintSquare(u.slice(0, 2));
    setDojoFeedback(`Hint: Move the piece on ${u.slice(0, 2).toUpperCase()}.`, 'info');
  }

  function openPatternLoops() {
    loadStorage();
    enterDojoMode('loops');
    if (loopState.index >= loopState.setSize) {
      loopState.index = 0;
      loopState.solvedInCycle = 0;
      loopState.elapsedMs = 0;
    }
    loopCycleDone = false;
    renderPatternLoopsPanel();
    loadCurrentLoopPuzzle();
    startLoopTimer();
  }

  // ============================================================================
  // MODE 2: DANGER SENSE (Safe vs Trap Tactical Radar)
  // ============================================================================

  function pickNextDangerItem() {
    const pool = DANGER_BANK.filter((d) => d.id !== lastDangerId);
    return pool[Math.floor(Math.random() * pool.length)] || DANGER_BANK[0];
  }

  function renderDangerSensePanel() {
    const panel = ensureDojoPanel();
    if (!panel) return;

    const acc = dangerStats.total > 0 ? Math.round((dangerStats.correct / dangerStats.total) * 100) + '%' : '—';

    panel.innerHTML = `
      <div class="pz-header">
        <div class="pz-title-group">
          <span class="pz-badge">RADAR</span>
          <h2>Danger Sense</h2>
        </div>
        <button type="button" id="dojo-exit-btn" class="btn-tiny">Exit</button>
      </div>

      <div class="pz-stats-bar">
        <div class="pz-stat">
          <span class="pz-stat-label">Accuracy</span>
          <span class="pz-stat-val" id="ds-acc-val">${acc}</span>
        </div>
        <div class="pz-stat">
          <span class="pz-stat-label">Streak</span>
          <span class="pz-stat-val" id="ds-streak-val">${dangerStats.streak}</span>
        </div>
        <div class="pz-stat">
          <span class="pz-stat-label">Best</span>
          <span class="pz-stat-val" id="ds-best-val">${dangerStats.bestStreak}</span>
        </div>
      </div>

      <div class="pz-mission-box" id="ds-mission-box"></div>

      <div id="ds-judge-row" class="ds-judge-row">
        <button type="button" id="ds-btn-safe" class="ds-btn ds-btn-safe">✓ Safe Move</button>
        <button type="button" id="ds-btn-trap" class="ds-btn ds-btn-trap">⚠ Trap (Blunder!)</button>
      </div>

      <div id="dojo-feedback" class="kiyo-import-status" hidden></div>

      <button type="button" id="ds-next-btn" class="rv-btn-primary" style="width:100%;" hidden>Next Position ▶</button>
    `;

    document.getElementById('dojo-exit-btn').addEventListener('click', exit);
    document.getElementById('ds-btn-safe').addEventListener('click', () => submitDangerJudgment(false));
    document.getElementById('ds-btn-trap').addEventListener('click', () => submitDangerJudgment(true));
    document.getElementById('ds-next-btn').addEventListener('click', loadNextDangerScenario);
  }

  function loadNextDangerScenario() {
    if (!window.KiyoBoard) return;
    dangerItem = pickNextDangerItem();
    lastDangerId = dangerItem.id;
    dangerPhase = 'judge';

    const mover = (dangerItem.fen.split(/\s+/)[1] || 'b') === 'w' ? 'White' : 'Black';
    const punisherColor = mover === 'White' ? 'b' : 'w';

    const mission = document.getElementById('ds-mission-box');
    if (mission) {
      mission.innerHTML = `
        <div class="pz-mission-top">
          <span class="kiyo-color-dot ${mover === 'White' ? 'kiyo-dot-white' : 'kiyo-dot-black'}"></span>
          <strong>${mover} considers <span class="ds-cand-move">${escapeHtml(dangerItem.candidateSan)}</span></strong>
        </div>
        <div class="pz-meta-tag">Look at the orange arrow. Is this move safe, or does it blunder into a tactic?</div>
      `;
    }

    const judgeRow = document.getElementById('ds-judge-row');
    const nextBtn = document.getElementById('ds-next-btn');
    if (judgeRow) judgeRow.hidden = false;
    if (nextBtn) nextBtn.hidden = true;
    setDojoFeedback('', 'info');

    window.KiyoBoard.setBeforeMoveHook(null);
    window.KiyoBoard.setNavigationHook(null);
    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setFlipped(punisherColor === 'b');
    window.KiyoBoard.loadFen(dangerItem.fen);
    window.KiyoBoard.setInteractive(false, null);

    const u = dangerItem.candidateUci;
    window.KiyoBoard.setArrows([{
      from: u.slice(0, 2),
      to: u.slice(2, 4),
      color: '#e68a2e',
      opacity: 0.9
    }]);
  }

  function submitDangerJudgment(userSaysBlunder) {
    if (activeMode !== 'danger' || dangerPhase !== 'judge' || !dangerItem) return;

    const judgeRow = document.getElementById('ds-judge-row');
    if (judgeRow) judgeRow.hidden = true;

    const u = dangerItem.candidateUci;
    const punisherColor = (dangerItem.fen.split(/\s+/)[1] || 'b') === 'w' ? 'b' : 'w';

    window.KiyoBoard.setArrows([]);
    window.KiyoBoard.makeMove(u.slice(0, 2), u.slice(2, 4), u[4], { silentHook: true, skipAnim: false });

    const guessedRight = userSaysBlunder === dangerItem.isBlunder;

    if (dangerItem.isBlunder && guessedRight) {
      dangerPhase = 'punish';
      setDojoFeedback(`Good eye! ${dangerItem.candidateSan} is a blunder — now play the refutation on the board!`, 'info');
      window.KiyoBoard.setInteractive(true, punisherColor);
      window.KiyoBoard.setBeforeMoveHook(handleDangerPunishAttempt);
      return;
    }

    dangerPhase = 'done';
    dangerStats.total++;
    if (guessedRight) {
      dangerStats.correct++;
      dangerStats.streak++;
      if (dangerStats.streak > dangerStats.bestStreak) dangerStats.bestStreak = dangerStats.streak;
      setDojoFeedback(`Spot on! ${dangerItem.reason}`, 'success');
    } else {
      dangerStats.streak = 0;
      if (dangerItem.isBlunder && dangerItem.refutationUci) {
        const r = dangerItem.refutationUci;
        window.KiyoBoard.setArrows([{ from: r.slice(0, 2), to: r.slice(2, 4), color: '#d93b3b', opacity: 0.9 }]);
      }
      setDojoFeedback(`Missed it! ${dangerItem.reason}`, 'error');
    }

    saveDangerStats();
    updateDangerStatDom();

    const nextBtn = document.getElementById('ds-next-btn');
    if (nextBtn) nextBtn.hidden = false;

    if (guessedRight && window.KiyoDashboard && typeof window.KiyoDashboard.recordActivity === 'function') {
      window.KiyoDashboard.recordActivity('danger-sense');
    }
  }

  function handleDangerPunishAttempt(attempt) {
    if (activeMode !== 'danger' || dangerPhase !== 'punish' || !dangerItem) return false;
    const uci = `${attempt.from}${attempt.to}${attempt.promotion || ''}`;
    const expected = dangerItem.refutationUci;

    let isAltMate = false;
    if (uci !== expected && typeof window.Chess === 'function') {
      try {
        const g = new window.Chess(attempt.fenBefore);
        const mv = g.move({ from: attempt.from, to: attempt.to, promotion: attempt.promotion });
        if (mv && g.isCheckmate()) isAltMate = true;
      } catch (_) {}
    }

    if (uci !== expected && !isAltMate) {
      if (window.KiyoSound) window.KiyoSound.play('check');
      setDojoFeedback('Not the punishment — find the sharpest tactic!', 'error');
      return false;
    }

    dangerPhase = 'done';
    dangerStats.total++;
    dangerStats.correct++;
    dangerStats.streak++;
    if (dangerStats.streak > dangerStats.bestStreak) dangerStats.bestStreak = dangerStats.streak;
    saveDangerStats();
    updateDangerStatDom();

    window.KiyoBoard.setBeforeMoveHook(null);
    window.KiyoBoard.setInteractive(false, null);
    setDojoFeedback(`Punished! ${dangerItem.reason}`, 'success');

    const nextBtn = document.getElementById('ds-next-btn');
    if (nextBtn) nextBtn.hidden = false;

    if (window.KiyoDashboard && typeof window.KiyoDashboard.recordActivity === 'function') {
      window.KiyoDashboard.recordActivity('danger-sense');
    }
    return true;
  }

  function updateDangerStatDom() {
    const accEl = document.getElementById('ds-acc-val');
    const strEl = document.getElementById('ds-streak-val');
    const bestEl = document.getElementById('ds-best-val');
    if (accEl) accEl.textContent = dangerStats.total > 0 ? Math.round((dangerStats.correct / dangerStats.total) * 100) + '%' : '—';
    if (strEl) strEl.textContent = String(dangerStats.streak);
    if (bestEl) bestEl.textContent = String(dangerStats.bestStreak);
  }

  function openDangerSense() {
    loadStorage();
    enterDojoMode('danger');
    renderDangerSensePanel();
    loadNextDangerScenario();
  }

  // ============================================================================
  // MODE 3: WIN CLOSER (Convert +3.0 to +6.5 Positions vs Stockfish)
  // ============================================================================

  function getCloserGuardMeta(state) {
    switch (state) {
      case 'crushing':
        return { cls: 'is-crushing', label: 'Crushing Edge', note: 'Total domination — mate or claim conversion!' };
      case 'solid':
        return { cls: 'is-solid', label: 'Advantage Held', note: 'Clean technique — keep simplifying & pressing.' };
      case 'warning':
        return { cls: 'is-warning', label: 'Edge Narrowing', note: 'Stay sharp — opponent is finding counterplay.' };
      case 'thrown':
        return { cls: 'is-thrown', label: 'Advantage Slipped!', note: 'Tough slip — hit Takeback to fix that move, or battle on.' };
      default:
        return { cls: 'is-ready', label: 'Ready to Convert', note: 'Play calmly and deny counterplay.' };
    }
  }

  function renderWinCloserPanel() {
    const panel = ensureDojoPanel();
    if (!panel) return;

    const doneCount = closerStats.completedIds.length;
    const guard = getCloserGuardMeta(closerGuardState);
    const activeId = closerItem ? closerItem.id : '';

    const listHtml = WIN_CLOSER_BANK.map((sc) => {
      const done = closerStats.completedIds.includes(sc.id);
      const isCur = sc.id === activeId;
      return `
        <button type="button" class="dojo-drill-row${isCur ? ' is-active' : ''}${done ? ' is-mastered' : ''}" data-closer-id="${sc.id}">
          <span class="dojo-drill-check" aria-hidden="true">${done ? '✓' : '👑'}</span>
          <span class="dojo-drill-main">
            <strong>${escapeHtml(sc.title)}</strong>
            <small>${escapeHtml(sc.tag)}</small>
          </span>
        </button>`;
    }).join('');

    panel.innerHTML = `
      <div class="pz-header">
        <div class="pz-title-group">
          <span class="pz-badge">CLOSER</span>
          <h2>Win Closer</h2>
        </div>
        <button type="button" id="dojo-exit-btn" class="btn-tiny">Exit</button>
      </div>

      <div class="pz-stats-bar">
        <div class="pz-stat">
          <span class="pz-stat-label">Closed</span>
          <span class="pz-stat-val" id="wc-closed-val">${doneCount}/${WIN_CLOSER_BANK.length}</span>
        </div>
        <div class="pz-stat">
          <span class="pz-stat-label">Moves</span>
          <span class="pz-stat-val" id="wc-moves-val">${closerMoveCount}</span>
        </div>
        <div class="pz-stat">
          <span class="pz-stat-label">Streak</span>
          <span class="pz-stat-val" id="wc-streak-val">${closerStats.streak}</span>
        </div>
      </div>

      <div class="dojo-control-strip">
        <label class="dojo-inline-label" for="wc-elo-select">Defense</label>
        <select id="wc-elo-select" class="rv-depth-select">
          <option value="1400"${closerElo === 1400 ? ' selected' : ''}>1400 — Club</option>
          <option value="1800"${closerElo === 1800 ? ' selected' : ''}>1800 — Sharp</option>
          <option value="2200"${closerElo === 2200 ? ' selected' : ''}>2200 — Master</option>
          <option value="0"${closerElo === 0 ? ' selected' : ''}>Max — Stockfish 19</option>
        </select>
        <button type="button" id="wc-custom-btn" class="btn-tiny" title="Convert your current Free Board position">Use Board</button>
      </div>

      <div class="pz-mission-box" id="wc-mission-box"></div>

      <div id="wc-guard-bar" class="dojo-guard-bar ${guard.cls}">
        <span class="dojo-guard-dot"></span>
        <div class="dojo-guard-copy">
          <strong id="wc-guard-label">${guard.label}</strong>
          <small id="wc-guard-note">${guard.note}</small>
        </div>
      </div>

      <div id="dojo-feedback" class="kiyo-import-status" hidden></div>

      <button type="button" id="wc-claim-btn" class="rv-btn-primary" style="width:100%;" ${closerCanClaimWin && !closerDone ? '' : 'hidden'}>👑 Claim Clean Conversion</button>

      <div class="pz-actions-row">
        <button type="button" id="wc-takeback-btn" class="btn-tiny">↩ Takeback</button>
        <button type="button" id="wc-hint-btn" class="btn-tiny">💡 Hint</button>
        <button type="button" id="wc-retry-btn" class="btn-tiny">↻ Retry</button>
        <button type="button" id="wc-next-btn" class="btn-tiny">Next ▶</button>
      </div>

      <div class="dojo-drill-list-wrap">
        <div class="dojo-list-heading">Practical Scenarios</div>
        <div class="dojo-drill-list">${listHtml}</div>
      </div>
    `;

    document.getElementById('dojo-exit-btn').addEventListener('click', exit);
    document.getElementById('wc-elo-select').addEventListener('change', (e) => {
      closerElo = parseInt(e.target.value, 10) || 0;
    });
    document.getElementById('wc-custom-btn').addEventListener('click', loadCurrentBoardIntoCloser);
    document.getElementById('wc-takeback-btn').addEventListener('click', takebackCloserMove);
    document.getElementById('wc-hint-btn').addEventListener('click', showCloserHint);
    document.getElementById('wc-retry-btn').addEventListener('click', () => {
      if (closerItem) loadCloserScenario(closerItem);
    });
    document.getElementById('wc-next-btn').addEventListener('click', loadNextCloserScenario);
    document.getElementById('wc-claim-btn').addEventListener('click', () => {
      if (!closerDone && closerCanClaimWin) {
        completeCloserWin('Clean conversion claimed! You crushed all counterplay.');
      }
    });

    panel.querySelectorAll('[data-closer-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = WIN_CLOSER_BANK.find((it) => it.id === btn.dataset.closerId);
        if (sc) loadCloserScenario(sc);
      });
    });

    updateCloserMissionBox();
  }

  function updateCloserMissionBox() {
    const box = document.getElementById('wc-mission-box');
    if (!box || !closerItem) return;

    const sideLabel = closerPlayerColor === 'w' ? 'White' : 'Black';
    box.innerHTML = `
      <div class="pz-mission-top">
        <span class="kiyo-color-dot ${closerPlayerColor === 'w' ? 'kiyo-dot-white' : 'kiyo-dot-black'}"></span>
        <strong>Convert as ${sideLabel}</strong>
        <span class="pz-rating-pill">${escapeHtml(closerItem.tag)}</span>
      </div>
      <div class="pz-puzzle-title">${escapeHtml(closerItem.title)}</div>
      <div class="pz-meta-tag">${escapeHtml(closerItem.plan)}</div>
    `;
  }

  function updateCloserGuardDom() {
    const bar = document.getElementById('wc-guard-bar');
    const lbl = document.getElementById('wc-guard-label');
    const note = document.getElementById('wc-guard-note');
    const movesEl = document.getElementById('wc-moves-val');
    const claimBtn = document.getElementById('wc-claim-btn');

    const guard = getCloserGuardMeta(closerGuardState);
    if (bar) bar.className = `dojo-guard-bar ${guard.cls}`;
    if (lbl) lbl.textContent = guard.label;
    if (note) note.textContent = guard.note;
    if (movesEl) movesEl.textContent = String(closerMoveCount);
    if (claimBtn) claimBtn.hidden = !(closerCanClaimWin && !closerDone);
  }

  function loadCloserScenario(scenario) {
    if (!window.KiyoBoard || !scenario) return;

    abortDojoSearch();
    clearTimeout(replyTimer);
    closerReqId++;

    closerItem = scenario;
    closerPlayerColor = (scenario.fen.split(/\s+/)[1] || 'w') === 'b' ? 'b' : 'w';
    closerBotColor = closerPlayerColor === 'w' ? 'b' : 'w';
    closerMoveCount = 0;
    closerThinking = false;
    closerDone = false;
    closerGuardState = 'ready';
    closerCanClaimWin = false;

    suppressPosHandler = true;
    try {
      window.KiyoBoard.setBeforeMoveHook(null);
      window.KiyoBoard.setHintSquare(null);
      window.KiyoBoard.setArrows([]);
      window.KiyoBoard.setPremoveEnabled(false);
      window.KiyoBoard.setFlipped(closerPlayerColor === 'b');
      window.KiyoBoard.loadFen(scenario.fen);
      window.KiyoBoard.setInteractive(true, closerPlayerColor);
      closerLastPly = window.KiyoBoard.getHistory().length;
    } finally {
      suppressPosHandler = false;
    }

    window.KiyoBoard.setNavigationHook((action) => {
      if (activeMode !== 'closer') return false;
      if (action === 'prev') {
        takebackCloserMove();
        return true;
      }
      return false;
    });

    renderWinCloserPanel();
    setDojoFeedback('', 'info');
  }

  function loadCurrentBoardIntoCloser() {
    const fen = getLiveFen();
    if (!fen || typeof window.Chess !== 'function') return;
    try {
      const g = new window.Chess(fen);
      if (g.isGameOver()) {
        setDojoFeedback('That board position is already over — load a live position first.', 'error');
        return;
      }
      loadCloserScenario({
        id: 'wc-custom',
        title: 'Custom Board Conversion',
        tag: 'Custom FEN',
        fen,
        plan: 'Convert your custom position cleanly against Stockfish without giving up counterplay.'
      });
    } catch (_) {
      setDojoFeedback('Could not read a valid FEN from the board.', 'error');
    }
  }

  function loadNextCloserScenario() {
    const curIdx = closerItem ? WIN_CLOSER_BANK.findIndex((s) => s.id === closerItem.id) : -1;
    const uncompleted = WIN_CLOSER_BANK.find((s, i) => i > curIdx && !closerStats.completedIds.includes(s.id))
      || WIN_CLOSER_BANK.find((s) => !closerStats.completedIds.includes(s.id))
      || WIN_CLOSER_BANK[(curIdx + 1) % WIN_CLOSER_BANK.length];
    if (uncompleted) loadCloserScenario(uncompleted);
  }

  function completeCloserWin(msg) {
    closerDone = true;
    closerThinking = false;
    closerCanClaimWin = false;
    closerStats.converted++;
    closerStats.streak++;
    if (closerItem && closerItem.id !== 'wc-custom' && !closerStats.completedIds.includes(closerItem.id)) {
      closerStats.completedIds.push(closerItem.id);
    }
    saveCloserStats();

    if (window.KiyoBoard) window.KiyoBoard.setInteractive(false, null);
    if (window.KiyoSound) window.KiyoSound.play('gameEnd');
    if (window.KiyoDashboard && typeof window.KiyoDashboard.recordActivity === 'function') {
      window.KiyoDashboard.recordActivity('win-closer');
    }

    renderWinCloserPanel();
    setDojoFeedback(msg, 'success');
  }

  function finishCloserFail(msg) {
    closerDone = true;
    closerThinking = false;
    closerCanClaimWin = false;
    closerStats.streak = 0;
    saveCloserStats();

    if (window.KiyoBoard) window.KiyoBoard.setInteractive(false, null);
    if (window.KiyoSound) window.KiyoSound.play('gameEnd');

    renderWinCloserPanel();
    setDojoFeedback(msg, 'error');
  }

  function checkCloserTerminal() {
    if (typeof window.Chess !== 'function') return false;
    const g = new window.Chess(getLiveFen());
    if (!g.isGameOver()) return false;

    if (g.isCheckmate()) {
      const winner = g.turn() === 'w' ? 'b' : 'w';
      if (winner === closerPlayerColor) {
        completeCloserWin(`Checkmate in ${closerMoveCount} moves! Ice-cold conversion.`);
      } else {
        finishCloserFail('Checkmated! Hit Retry and keep your king safe next run.');
      }
    } else if (g.isStalemate()) {
      finishCloserFail('Stalemate! Watch out for stalemate traps when ahead in material.');
    } else {
      finishCloserFail('Game drawn — the win slipped away. Hit Retry to convert cleanly!');
    }
    return true;
  }

  function onCloserPlayerMove() {
    if (activeMode !== 'closer' || closerDone || !window.KiyoBoard) return;
    closerMoveCount++;
    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setArrows([]);
    updateCloserGuardDom();

    if (checkCloserTerminal()) return;

    const fen = getLiveFen();
    const myReqId = ++closerReqId;
    closerThinking = true;
    window.KiyoBoard.setInteractive(false, null);
    setDojoFeedback('Stockfish is defending…', 'info');

    runDojoWorkerTask(async (w) => {
      if (activeMode !== 'closer' || myReqId !== closerReqId || closerDone) return null;
      configureDojoStrength(w, closerElo);
      await waitDojoReady(w);
      if (activeMode !== 'closer' || myReqId !== closerReqId || closerDone) return null;
      return searchOnDojoWorker(w, fen, 'go movetime 480');
    }).then((res) => {
      if (!res || !res.bestUci || activeMode !== 'closer' || myReqId !== closerReqId || closerDone) return;

      // Evaluate player's advantage guard from Stockfish's own search score
      const mine = evalForSide(res.eval, closerPlayerColor);
      if (mine.type === 'mate' && mine.value > 0) {
        closerGuardState = 'crushing';
        closerCanClaimWin = true;
      } else if (mine.type === 'mate' && mine.value < 0) {
        closerGuardState = 'thrown';
        closerCanClaimWin = false;
      } else if (mine.value >= 1100) {
        closerGuardState = 'crushing';
        closerCanClaimWin = closerMoveCount >= 4;
      } else if (mine.value >= 280) {
        closerGuardState = 'solid';
        closerCanClaimWin = false;
      } else if (mine.value >= 140) {
        closerGuardState = 'warning';
        closerCanClaimWin = false;
      } else {
        closerGuardState = 'thrown';
        closerCanClaimWin = false;
      }

      const u = res.bestUci;
      suppressPosHandler = true;
      try {
        window.KiyoBoard.makeMove(u.slice(0, 2), u.slice(2, 4), u[4], {
          silentHook: true,
          skipAnim: false
        });
        closerLastPly = window.KiyoBoard.getHistory().length;
      } finally {
        suppressPosHandler = false;
      }

      closerThinking = false;
      updateCloserGuardDom();

      if (checkCloserTerminal()) return;

      window.KiyoBoard.setInteractive(true, closerPlayerColor);
      if (closerGuardState === 'thrown') {
        setDojoFeedback('Whoa — your winning advantage slipped! Hit Takeback to find a cleaner move, or fight on.', 'error');
      } else if (closerCanClaimWin) {
        setDojoFeedback('Totally winning! Finish the checkmate or hit "Claim Clean Conversion" below.', 'success');
      } else {
        setDojoFeedback('', 'info');
      }
    }).catch((err) => {
      if (activeMode === 'closer' && myReqId === closerReqId) {
        closerThinking = false;
        window.KiyoBoard.setInteractive(true, closerPlayerColor);
        setDojoFeedback(err.message || 'Engine error while defending.', 'error');
      }
    });
  }

  function takebackCloserMove() {
    if (activeMode !== 'closer' || !window.KiyoBoard) return;
    const hist = window.KiyoBoard.getHistory();
    if (!hist.length) return;

    abortDojoSearch();
    closerReqId++;
    closerThinking = false;
    closerDone = false;
    closerCanClaimWin = false;

    const liveG = typeof window.Chess === 'function' ? new window.Chess(getLiveFen()) : null;
    const needTwo = liveG && liveG.turn() === closerPlayerColor && hist.length >= 2;

    suppressPosHandler = true;
    try {
      window.KiyoBoard.setHintSquare(null);
      window.KiyoBoard.setArrows([]);
      window.KiyoBoard.undo();
      if (needTwo) window.KiyoBoard.undo();
      closerLastPly = window.KiyoBoard.getHistory().length;
      closerMoveCount = Math.max(0, closerMoveCount - 1);
      window.KiyoBoard.setInteractive(true, closerPlayerColor);
    } finally {
      suppressPosHandler = false;
    }

    closerGuardState = 'ready';
    updateCloserGuardDom();
    setDojoFeedback('Takeback done — try a cleaner conversion move.', 'info');
  }

  function showCloserHint() {
    if (activeMode !== 'closer' || closerThinking || closerDone || !window.KiyoBoard) return;
    const fen = getLiveFen();
    const myReqId = closerReqId;
    setDojoFeedback('Calculating cleanest move…', 'info');

    runDojoWorkerTask(async (w) => {
      if (activeMode !== 'closer' || myReqId !== closerReqId || closerDone) return null;
      configureDojoStrength(w, 0);
      await waitDojoReady(w);
      if (activeMode !== 'closer' || myReqId !== closerReqId || closerDone) return null;
      return searchOnDojoWorker(w, fen, 'go depth 12');
    }).then((res) => {
      if (!res || !res.bestUci || activeMode !== 'closer' || myReqId !== closerReqId) return;
      const from = res.bestUci.slice(0, 2);
      const to = res.bestUci.slice(2, 4);
      window.KiyoBoard.setHintSquare(from);
      window.KiyoBoard.setArrows([{ from, to, color: '#e3a71e', opacity: 0.88 }]);
      setDojoFeedback(`Hint: Try moving from ${from.toUpperCase()} to ${to.toUpperCase()}.`, 'info');
    }).catch(() => {});
  }

  function openWinCloser() {
    loadStorage();
    enterDojoMode('closer');
    const first = WIN_CLOSER_BANK.find((s) => !closerStats.completedIds.includes(s.id)) || WIN_CLOSER_BANK[0];
    loadCloserScenario(first);
  }

  // ============================================================================
  // MODE 4: ENDGAME DOJO (Essential Theoretical Endgames vs Stockfish)
  // ============================================================================

  function getFilteredEndgames() {
    if (endgameCategory === 'all') return ENDGAME_BANK;
    return ENDGAME_BANK.filter((e) => e.category === endgameCategory);
  }

  function renderEndgamePanel() {
    const panel = ensureDojoPanel();
    if (!panel) return;

    const filtered = getFilteredEndgames();
    const activeId = endgameItem ? endgameItem.id : '';
    const masteredCount = endgameStats.masteredIds.length;

    const cats = [
      { id: 'all',   label: 'All' },
      { id: 'pawn',  label: 'Pawn' },
      { id: 'rook',  label: 'Rook' },
      { id: 'mates', label: 'Mates' },
      { id: 'minor', label: 'Heavy/Minor' }
    ];

    const listHtml = filtered.map((eg) => {
      const done = endgameStats.masteredIds.includes(eg.id);
      const isCur = eg.id === activeId;
      const goalLabel = eg.goal === 'draw' ? `Hold Draw (${eg.holdMoves}m)` : 'Checkmate';
      return `
        <button type="button" class="dojo-drill-row${isCur ? ' is-active' : ''}${done ? ' is-mastered' : ''}" data-endgame-id="${eg.id}">
          <span class="dojo-drill-check" aria-hidden="true">${done ? '✓' : eg.goal === 'draw' ? '🛡️' : '♜'}</span>
          <span class="dojo-drill-main">
            <strong>${escapeHtml(eg.title)}</strong>
            <small>${goalLabel}</small>
          </span>
        </button>`;
    }).join('');

    const goalStatText = endgameItem && endgameItem.goal === 'draw'
      ? `${endgameMoveCount}/${endgameItem.holdMoves}`
      : String(endgameMoveCount);

    panel.innerHTML = `
      <div class="pz-header">
        <div class="pz-title-group">
          <span class="pz-badge">ENDGAME</span>
          <h2>Endgame Dojo</h2>
        </div>
        <button type="button" id="dojo-exit-btn" class="btn-tiny">Exit</button>
      </div>

      <div class="pz-stats-bar">
        <div class="pz-stat">
          <span class="pz-stat-label">Mastered</span>
          <span class="pz-stat-val" id="eg-mastered-val">${masteredCount}/${ENDGAME_BANK.length}</span>
        </div>
        <div class="pz-stat">
          <span class="pz-stat-label">${endgameItem && endgameItem.goal === 'draw' ? 'Held' : 'Moves'}</span>
          <span class="pz-stat-val" id="eg-moves-val">${goalStatText}</span>
        </div>
        <div class="pz-stat">
          <span class="pz-stat-label">Streak</span>
          <span class="pz-stat-val" id="eg-streak-val">${endgameStats.streak}</span>
        </div>
      </div>

      <div class="pz-theme-bar">
        ${cats
          .map(
            (c) =>
              `<button type="button" class="pz-theme-pill${endgameCategory === c.id ? ' is-active' : ''}" data-eg-cat="${c.id}">${c.label}</button>`
          )
          .join('')}
      </div>

      <div class="dojo-control-strip">
        <label class="dojo-inline-label" for="eg-elo-select">Stockfish</label>
        <select id="eg-elo-select" class="rv-depth-select">
          <option value="0"${endgameDefenseElo === 0 ? ' selected' : ''}>Optimal (Max)</option>
          <option value="2200"${endgameDefenseElo === 2200 ? ' selected' : ''}>Master (2200)</option>
          <option value="1700"${endgameDefenseElo === 1700 ? ' selected' : ''}>Club (1700)</option>
        </select>
        <button type="button" id="eg-tip-toggle" class="btn-tiny">${endgameShowTip ? 'Hide Tip' : 'Show Tip'}</button>
      </div>

      <div class="pz-mission-box" id="eg-mission-box"></div>

      <div id="dojo-feedback" class="kiyo-import-status" hidden></div>

      <div class="pz-actions-row">
        <button type="button" id="eg-takeback-btn" class="btn-tiny">↩ Takeback</button>
        <button type="button" id="eg-hint-btn" class="btn-tiny">💡 Hint</button>
        <button type="button" id="eg-retry-btn" class="btn-tiny">↻ Retry</button>
        <button type="button" id="eg-next-btn" class="btn-tiny">Next ▶</button>
      </div>

      <div class="dojo-drill-list-wrap">
        <div class="dojo-list-heading">Endgame Drills (${filtered.length})</div>
        <div class="dojo-drill-list">${listHtml}</div>
      </div>
    `;

    document.getElementById('dojo-exit-btn').addEventListener('click', exit);
    document.getElementById('eg-elo-select').addEventListener('change', (e) => {
      endgameDefenseElo = parseInt(e.target.value, 10) || 0;
    });
    document.getElementById('eg-tip-toggle').addEventListener('click', () => {
      endgameShowTip = !endgameShowTip;
      renderEndgamePanel();
    });
    document.getElementById('eg-takeback-btn').addEventListener('click', takebackEndgameMove);
    document.getElementById('eg-hint-btn').addEventListener('click', showEndgameHint);
    document.getElementById('eg-retry-btn').addEventListener('click', () => {
      if (endgameItem) loadEndgameScenario(endgameItem);
    });
    document.getElementById('eg-next-btn').addEventListener('click', loadNextEndgameScenario);

    panel.querySelectorAll('[data-eg-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        endgameCategory = btn.dataset.egCat;
        const list = getFilteredEndgames();
        if (list.length && (!endgameItem || !list.some((e) => e.id === endgameItem.id))) {
          loadEndgameScenario(list[0]);
        } else {
          renderEndgamePanel();
        }
      });
    });

    panel.querySelectorAll('[data-endgame-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = ENDGAME_BANK.find((it) => it.id === btn.dataset.endgameId);
        if (sc) loadEndgameScenario(sc);
      });
    });

    updateEndgameMissionBox();
  }

  function updateEndgameMissionBox() {
    const box = document.getElementById('eg-mission-box');
    if (!box || !endgameItem) return;

    const sideLabel = endgamePlayerColor === 'w' ? 'White' : 'Black';
    const goalBadge = endgameItem.goal === 'draw' ? 'HOLD DRAW' : 'WIN / MATE';
    const goalSentence = endgameItem.goal === 'draw'
      ? `Hold the draw for ${endgameItem.holdMoves} moves (or reach a dead draw) as ${sideLabel}.`
      : `Deliver checkmate as ${sideLabel} against Stockfish.`;

    box.innerHTML = `
      <div class="pz-mission-top">
        <span class="kiyo-color-dot ${endgamePlayerColor === 'w' ? 'kiyo-dot-white' : 'kiyo-dot-black'}"></span>
        <strong>${sideLabel} to move</strong>
        <span class="pz-rating-pill${endgameItem.goal === 'draw' ? ' is-draw-goal' : ''}">${goalBadge}</span>
      </div>
      <div class="pz-puzzle-title">${escapeHtml(endgameItem.title)}</div>
      <div class="pz-meta-tag">${goalSentence}</div>
      ${endgameShowTip ? `<div class="dojo-tip-box"><strong>Tip:</strong> ${escapeHtml(endgameItem.tip)}</div>` : ''}
    `;
  }

  function loadEndgameScenario(scenario) {
    if (!window.KiyoBoard || !scenario) return;

    abortDojoSearch();
    clearTimeout(replyTimer);
    endgameReqId++;

    endgameItem = scenario;
    endgamePlayerColor = (scenario.fen.split(/\s+/)[1] || 'w') === 'b' ? 'b' : 'w';
    endgameBotColor = endgamePlayerColor === 'w' ? 'b' : 'w';
    endgameMoveCount = 0;
    endgameThinking = false;
    endgameDone = false;
    endgameLastEval = null;

    suppressPosHandler = true;
    try {
      window.KiyoBoard.setBeforeMoveHook(null);
      window.KiyoBoard.setHintSquare(null);
      window.KiyoBoard.setArrows([]);
      window.KiyoBoard.setPremoveEnabled(false);
      window.KiyoBoard.setFlipped(endgamePlayerColor === 'b');
      window.KiyoBoard.loadFen(scenario.fen);
      window.KiyoBoard.setInteractive(true, endgamePlayerColor);
      endgameLastPly = window.KiyoBoard.getHistory().length;
    } finally {
      suppressPosHandler = false;
    }

    window.KiyoBoard.setNavigationHook((action) => {
      if (activeMode !== 'endgame') return false;
      if (action === 'prev') {
        takebackEndgameMove();
        return true;
      }
      return false;
    });

    renderEndgamePanel();
    setDojoFeedback('', 'info');
  }

  function loadNextEndgameScenario() {
    const list = getFilteredEndgames();
    if (!list.length) return;
    const curIdx = endgameItem ? list.findIndex((e) => e.id === endgameItem.id) : -1;
    const next = list[(curIdx + 1) % list.length];
    loadEndgameScenario(next);
  }

  function completeEndgameMastery(msg) {
    endgameDone = true;
    endgameThinking = false;
    endgameStats.completedRuns++;
    endgameStats.streak++;
    if (endgameItem && !endgameStats.masteredIds.includes(endgameItem.id)) {
      endgameStats.masteredIds.push(endgameItem.id);
    }
    saveEndgameStats();

    if (window.KiyoBoard) window.KiyoBoard.setInteractive(false, null);
    if (window.KiyoSound) window.KiyoSound.play('gameEnd');
    if (window.KiyoDashboard && typeof window.KiyoDashboard.recordActivity === 'function') {
      window.KiyoDashboard.recordActivity('endgame-dojo');
    }

    renderEndgamePanel();
    setDojoFeedback(msg, 'success');
  }

  function failEndgameDrill(msg) {
    endgameDone = true;
    endgameThinking = false;
    endgameStats.streak = 0;
    saveEndgameStats();

    if (window.KiyoBoard) window.KiyoBoard.setInteractive(false, null);
    if (window.KiyoSound) window.KiyoSound.play('gameEnd');

    renderEndgamePanel();
    setDojoFeedback(msg, 'error');
  }

  function checkEndgameTerminal() {
    if (typeof window.Chess !== 'function' || !endgameItem) return false;
    const g = new window.Chess(getLiveFen());
    if (!g.isGameOver()) return false;

    if (g.isCheckmate()) {
      const winner = g.turn() === 'w' ? 'b' : 'w';
      if (winner === endgamePlayerColor) {
        completeEndgameMastery(`Mastered! Checkmate delivered in ${endgameMoveCount} moves.`);
      } else {
        failEndgameDrill('Checkmated by Stockfish. Hit Retry and review the technique tip!');
      }
      return true;
    }

    // Any official draw (stalemate, insufficient material, 3-fold, 50-move)
    if (endgameItem.goal === 'draw') {
      completeEndgameMastery(`Textbook defense! Draw achieved cleanly in ${endgameMoveCount} moves.`);
    } else if (g.isStalemate()) {
      failEndgameDrill('Stalemate! Give the enemy king a flight square before closing the net.');
    } else {
      failEndgameDrill('Draw reached — the winning technique slipped. Hit Retry to lock it in!');
    }
    return true;
  }

  function onEndgamePlayerMove() {
    if (activeMode !== 'endgame' || endgameDone || !window.KiyoBoard || !endgameItem) return;
    endgameMoveCount++;
    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setArrows([]);

    const movesEl = document.getElementById('eg-moves-val');
    if (movesEl) {
      movesEl.textContent = endgameItem.goal === 'draw'
        ? `${endgameMoveCount}/${endgameItem.holdMoves}`
        : String(endgameMoveCount);
    }

    if (checkEndgameTerminal()) return;

    const fen = getLiveFen();
    const myReqId = ++endgameReqId;
    endgameThinking = true;
    window.KiyoBoard.setInteractive(false, null);
    setDojoFeedback('Stockfish is calculating optimal defense…', 'info');

    runDojoWorkerTask(async (w) => {
      if (activeMode !== 'endgame' || myReqId !== endgameReqId || endgameDone) return null;
      configureDojoStrength(w, endgameDefenseElo);
      await waitDojoReady(w);
      if (activeMode !== 'endgame' || myReqId !== endgameReqId || endgameDone) return null;
      return searchOnDojoWorker(w, fen, 'go movetime 460');
    }).then((res) => {
      if (!res || !res.bestUci || activeMode !== 'endgame' || myReqId !== endgameReqId || endgameDone) return;

      endgameLastEval = res.eval;
      const u = res.bestUci;

      suppressPosHandler = true;
      try {
        window.KiyoBoard.makeMove(u.slice(0, 2), u.slice(2, 4), u[4], {
          silentHook: true,
          skipAnim: false
        });
        endgameLastPly = window.KiyoBoard.getHistory().length;
      } finally {
        suppressPosHandler = false;
      }

      endgameThinking = false;

      if (checkEndgameTerminal()) return;

      const botScore = evalForSide(res.eval, endgameBotColor);
      const playerScore = evalForSide(res.eval, endgamePlayerColor);

      // Hold-Draw Goal Verification
      if (endgameItem.goal === 'draw') {
        const heldSafely = botScore.type === 'cp' && botScore.value <= 160;
        if (endgameMoveCount >= endgameItem.holdMoves && heldSafely) {
          completeEndgameMastery(`Mastered! You held the theoretical draw cleanly for ${endgameItem.holdMoves} moves.`);
          return;
        }
        window.KiyoBoard.setInteractive(true, endgamePlayerColor);
        if (botScore.type === 'mate' && botScore.value > 0) {
          setDojoFeedback('Careful — Stockfish found a forced win! Hit Takeback to repair your fortress.', 'error');
        } else if (botScore.type === 'cp' && botScore.value >= 240) {
          setDojoFeedback('Fortress cracked! Try Takeback to keep the draw intact.', 'error');
        } else {
          setDojoFeedback(`Solid hold (${endgameMoveCount}/${endgameItem.holdMoves}) — keep the fortress tight.`, 'info');
        }
        return;
      }

      // Win Goal Feedback
      window.KiyoBoard.setInteractive(true, endgamePlayerColor);
      if (playerScore.type === 'cp' && playerScore.value <= 45) {
        setDojoFeedback('Careful — that move may allow a draw! Hit Takeback or 💡 Hint to stay on the winning path.', 'error');
      } else {
        setDojoFeedback('', 'info');
      }
    }).catch((err) => {
      if (activeMode === 'endgame' && myReqId === endgameReqId) {
        endgameThinking = false;
        window.KiyoBoard.setInteractive(true, endgamePlayerColor);
        setDojoFeedback(err.message || 'Engine error during endgame drill.', 'error');
      }
    });
  }

  function takebackEndgameMove() {
    if (activeMode !== 'endgame' || !window.KiyoBoard) return;
    const hist = window.KiyoBoard.getHistory();
    if (!hist.length) return;

    abortDojoSearch();
    endgameReqId++;
    endgameThinking = false;
    endgameDone = false;

    const liveG = typeof window.Chess === 'function' ? new window.Chess(getLiveFen()) : null;
    const needTwo = liveG && liveG.turn() === endgamePlayerColor && hist.length >= 2;

    suppressPosHandler = true;
    try {
      window.KiyoBoard.setHintSquare(null);
      window.KiyoBoard.setArrows([]);
      window.KiyoBoard.undo();
      if (needTwo) window.KiyoBoard.undo();
      endgameLastPly = window.KiyoBoard.getHistory().length;
      endgameMoveCount = Math.max(0, endgameMoveCount - 1);
      window.KiyoBoard.setInteractive(true, endgamePlayerColor);
    } finally {
      suppressPosHandler = false;
    }

    const movesEl = document.getElementById('eg-moves-val');
    if (movesEl && endgameItem) {
      movesEl.textContent = endgameItem.goal === 'draw'
        ? `${endgameMoveCount}/${endgameItem.holdMoves}`
        : String(endgameMoveCount);
    }
    setDojoFeedback('Takeback done — test another endgame idea.', 'info');
  }

  function showEndgameHint() {
    if (activeMode !== 'endgame' || endgameThinking || endgameDone || !window.KiyoBoard) return;
    const fen = getLiveFen();
    const myReqId = endgameReqId;
    setDojoFeedback('Finding exact endgame move…', 'info');

    runDojoWorkerTask(async (w) => {
      if (activeMode !== 'endgame' || myReqId !== endgameReqId || endgameDone) return null;
      configureDojoStrength(w, 0);
      await waitDojoReady(w);
      if (activeMode !== 'endgame' || myReqId !== endgameReqId || endgameDone) return null;
      return searchOnDojoWorker(w, fen, 'go depth 14');
    }).then((res) => {
      if (!res || !res.bestUci || activeMode !== 'endgame' || myReqId !== endgameReqId) return;
      const from = res.bestUci.slice(0, 2);
      const to = res.bestUci.slice(2, 4);
      window.KiyoBoard.setHintSquare(from);
      window.KiyoBoard.setArrows([{ from, to, color: '#4fa63a', opacity: 0.9 }]);
      setDojoFeedback(`Best technique: move ${from.toUpperCase()} → ${to.toUpperCase()}.`, 'info');
    }).catch(() => {});
  }

  function openEndgameDojo() {
    loadStorage();
    enterDojoMode('endgame');
    endgameCategory = 'all';
    const first = ENDGAME_BANK.find((e) => !endgameStats.masteredIds.includes(e.id)) || ENDGAME_BANK[0];
    loadEndgameScenario(first);
  }

  loadStorage();
  window.addEventListener('beforeunload', terminateDojoWorker);

  window.KiyoDojo = {
    openPatternLoops,
    openDangerSense,
    openWinCloser,
    openEndgameDojo,
    exit,
    isActive: () => Boolean(activeMode),
    getMode: () => activeMode,
    getLoopProgress: () => ({
      cycle: loopState.cycle,
      index: Math.min(loopState.setSize, loopState.index),
      setSize: loopState.setSize
    }),
    getCloserStats: () => ({
      converted: closerStats.converted,
      completed: closerStats.completedIds.length,
      total: WIN_CLOSER_BANK.length,
      streak: closerStats.streak
    }),
    getEndgameStats: () => ({
      mastered: endgameStats.masteredIds.length,
      total: ENDGAME_BANK.length,
      streak: endgameStats.streak
    })
  };
})();
