/**
 * Kiyo's Chess World — Phase 6.2 Upgrade
 * Stockfish 19 (lite-single WASM) Web Worker Engine Controller
 *   - Show Opponent's Threat Toggle (Null-move threat scan + dashed crimson arrow)
 *   - Clickable Hero Best Move Banner & Clickable Top-3 PV Lines
 *   - Human Moves Mode (Toggle + 1000–2000 Elo Selector)
 * Exposes window.KiyoEngine
 */
(function () {
  'use strict';

  const ENGINE_PATH = 'engine/stockfish-19-lite-single.js';
  const MULTI_PV = 3;
  const DEFAULT_DEPTH = 16;
  const MIN_DEPTH = 10;
  const MAX_SLIDER_DEPTH = 24;
  const MAX_BOOST_DEPTH = 30;
  const BOOST_STEP = 3;
  const THREAT_DEPTH = 12;
  const MAX_CACHE_ENTRIES = 500;
  const DEBOUNCE_MS = 55;

  const STORAGE_HUMAN_MODE = 'kiyo_human_mode';
  const STORAGE_HUMAN_ELO = 'kiyo_human_elo';
  const STORAGE_THREAT_MODE = 'kiyo_threat_mode';
  const HUMAN_ELOS = [1000, 1200, 1400, 1600, 1800, 2000];

  // Calm matte high-contrast palette for Top 3 arrows & PV rank badges
  const RANK_COLORS = [
    { color: '#4fa63a', opacity: 0.90 }, // #1 Best: Crisp Matte Sage/Emerald
    { color: '#c8874b', opacity: 0.76 }, // #2 Good: Warm Terracotta Amber
    { color: '#6b8aa3', opacity: 0.62 }  // #3 Alt:  Dusty Slate Blue
  ];

  // --- State ---
  let worker = null;
  let engineReady = false;
  let optionsDirty = false;
  let isSearching = false;
  let awaitingBestMove = false;
  let isPaused = false;

  let baseDepth = DEFAULT_DEPTH;
  let currentTargetDepth = DEFAULT_DEPTH;
  let currentFen = null;
  let activeSearch = null;       // Primary position search
  let activeThreatSearch = null; // Secondary null-move threat search
  let pendingSearch = null;
  let pendingThreatFen = null;
  let debounceTimer = null;
  let renderScheduled = false;

  // Human Mode & Threat Mode state
  let humanMode = false;
  let humanElo = 1400;
  let threatEnabled = false;
  try {
    humanMode = localStorage.getItem(STORAGE_HUMAN_MODE) === 'true';
    const savedElo = parseInt(localStorage.getItem(STORAGE_HUMAN_ELO) || '1400', 10);
    if (HUMAN_ELOS.includes(savedElo)) humanElo = savedElo;
    threatEnabled = localStorage.getItem(STORAGE_THREAT_MODE) === 'true';
  } catch (_) {}

  let latestLines = [];
  let latestTerminal = null; // { type: 'checkmate' | 'draw', winner?: 'w' | 'b' }
  let latestThreat = null;   // null | { status: 'loading' | 'inCheck' | 'ready', line?: object, nullFen?: string }
  let hoveredRank = null;
  let hoveredThreat = false;
  let lastFlipped = false;
  const expandedRanks = new Set();

  // Map<cacheKey, { depth, lines, terminal }>
  const evalCache = new Map();
  // Map<nullFenCore, { line }>
  const threatCache = new Map();
  const updateListeners = new Set();

  // DOM refs
  let evalBarEl, evalFillEl, evalLabelEl, panelEl;
  let statusDotEl, statusTextEl, depthSliderEl, depthValueEl;
  let boostBtnEl, pauseBtnEl, threatBtnEl, linesContainerEl;
  let heroCardEl, heroTagEl, heroPieceEl, heroMoveEl, heroScoreEl;
  let threatBarEl, threatMoveEl, threatScoreEl;
  let humanRowEl, humanToggleEl, humanEloSelectEl;

  // =========================================================================
  // 1. UCI / Worker Lifecycle & Mode Option Sync
  // =========================================================================

  function sendModeOptions(resetGame) {
    send('setoption name MultiPV value ' + MULTI_PV);
    send('setoption name Hash value 32');

    if (humanMode) {
      if (humanElo >= 1400) {
        send('setoption name UCI_LimitStrength value true');
        send('setoption name UCI_Elo value ' + humanElo);
      } else {
        send('setoption name UCI_LimitStrength value false');
        send('setoption name Skill Level value ' + (humanElo <= 1000 ? 1 : 4));
      }
    } else {
      send('setoption name UCI_LimitStrength value false');
      send('setoption name Skill Level value 20');
    }

    if (resetGame) send('ucinewgame');
    send('isready');
  }

  function getEffectiveDepth(requestedDepth, allowBoost) {
    if (!humanMode) return requestedDepth;
    if (allowBoost) return Math.min(18, requestedDepth);
    if (humanElo <= 1000) return Math.min(requestedDepth, 8);
    if (humanElo <= 1200) return Math.min(requestedDepth, 10);
    return Math.min(requestedDepth, 15);
  }

  function initWorker() {
    try {
      worker = new Worker(ENGINE_PATH);
    } catch (err) {
      console.error('[KiyoEngine] Failed to start worker:', err);
      setStatus('Worker blocked (run via local server or GitHub Pages)', 'error');
      return;
    }

    worker.onmessage = function (event) {
      const raw = typeof event.data === 'string' ? event.data : String(event.data || '');
      const lines = raw.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line) handleEngineLine(line);
      }
    };

    worker.onerror = function (err) {
      console.error('[KiyoEngine] Worker error:', err);
      setStatus('Engine error — check /engine/ files', 'error');
    };

    setStatus('Loading Stockfish 19...', 'loading');
    send('uci');
  }

  function send(cmd) {
    if (worker) worker.postMessage(cmd);
  }

  function handleEngineLine(line) {
    if (line === 'uciok') {
      optionsDirty = false;
      sendModeOptions(false);
      return;
    }

    if (line === 'readyok') {
      engineReady = true;
      setStatus(isPaused ? 'Paused' : 'Ready', isPaused ? 'paused' : 'idle');
      if (pendingSearch && !isPaused) {
        flushPendingSearch();
      } else if (pendingThreatFen && !isPaused) {
        flushPendingThreat();
      } else if (currentFen && !isPaused) {
        requestAnalysis(currentFen, getEffectiveDepth(baseDepth, false), false);
      }
      return;
    }

    if (line.startsWith('info ')) {
      if (activeThreatSearch) {
        parseThreatInfoLine(line);
      } else {
        parseInfoLine(line);
      }
      return;
    }

    if (line.startsWith('bestmove')) {
      if (activeThreatSearch) {
        handleThreatBestMove(line);
      } else {
        handleBestMove(line);
      }
    }
  }

  function parseInfoLine(line) {
    if (!activeSearch || awaitingBestMove) return;
    if (line.includes('upperbound') || line.includes('lowerbound')) return;

    const depthMatch = line.match(/\bdepth\s+(\d+)/);
    const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
    const pvMatch = line.match(/\bpv\s+(.+)$/);

    if (!depthMatch || !scoreMatch) return;

    const depth = parseInt(depthMatch[1], 10);
    const scoreType = scoreMatch[1];
    const rawScore = parseInt(scoreMatch[2], 10);

    if (depth === 0 && !pvMatch) {
      activeSearch.terminal = detectTerminalState(activeSearch.fen, scoreType, rawScore);
      return;
    }

    if (!pvMatch) return;

    const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
    const rank = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;
    if (rank > MULTI_PV) return;

    const pov = activeSearch.sideToMove === 'w' ? 1 : -1;
    const scoreValue = rawScore * pov;
    const uciMoves = pvMatch[1].trim().split(/\s+/);

    activeSearch.lines.set(rank, {
      rank,
      depth,
      scoreType,
      scoreValue,
      uciMoves
    });

    if (depth > activeSearch.maxDepthSeen) {
      activeSearch.maxDepthSeen = depth;
    }

    const sorted = getSortedLines(activeSearch.lines);
    latestLines = sorted;
    latestTerminal = null;

    if (depth >= 7 && rank === 1) {
      saveToCache(activeSearch.cacheKey, {
        depth: getCompletedDepth(sorted),
        lines: cloneLines(sorted),
        terminal: null
      });
    }

    scheduleRender();
  }

  function handleBestMove(line) {
    const finished = activeSearch;
    isSearching = false;

    if (finished && !awaitingBestMove) {
      if (line.includes('(none)') && finished.lines.size === 0) {
        const terminal = finished.terminal || detectTerminalState(finished.fen, 'cp', 0);
        latestLines = [];
        latestTerminal = terminal;
        saveToCache(finished.cacheKey, {
          depth: MAX_BOOST_DEPTH,
          lines: [],
          terminal
        });
        renderAll();
        setStatus(terminal.type === 'checkmate' ? 'Checkmate' : 'Draw', 'idle');
      } else if (finished.lines.size > 0) {
        const sorted = getSortedLines(finished.lines);
        latestLines = sorted;
        latestTerminal = null;
        const finalDepth = Math.max(finished.maxDepthSeen, getCompletedDepth(sorted));
        saveToCache(finished.cacheKey, {
          depth: finalDepth,
          lines: cloneLines(sorted),
          terminal: null
        });
        renderAll();
        setStatus((humanMode ? 'Human · ' : '') + 'Depth ' + finalDepth, 'idle');
        notifyListeners();
      }
    }

    activeSearch = null;
    awaitingBestMove = false;

    if (pendingSearch && !isPaused) {
      flushPendingSearch();
    } else if (pendingThreatFen && !isPaused) {
      flushPendingThreat();
    } else if (isPaused) {
      setStatus('Paused', 'paused');
    }
  }

  // ---- Opponent's Threat Null-Move Search ----

  function makeNullMoveFen(fen) {
    const parts = String(fen || '').trim().split(/\s+/);
    if (parts.length < 4) return null;
    parts[1] = parts[1] === 'w' ? 'b' : 'w';
    parts[3] = '-'; // En passant is invalid after passing a turn
    return parts.join(' ');
  }

  function isFenInCheck(fen) {
    if (!fen || typeof window.Chess !== 'function') return false;
    try {
      const g = new window.Chess(fen);
      return typeof g.inCheck === 'function' ? g.inCheck()
           : typeof g.isCheck === 'function' ? g.isCheck() : false;
    } catch (_) {
      return false;
    }
  }

  function prepareThreatForCurrentFen() {
    pendingThreatFen = null;
    hoveredThreat = false;

    if (!threatEnabled || !currentFen || isPaused) {
      latestThreat = null;
      return;
    }

    if (latestTerminal) {
      latestThreat = null;
      return;
    }

    if (isFenInCheck(currentFen)) {
      latestThreat = { status: 'inCheck' };
      return;
    }

    const nullFen = makeNullMoveFen(currentFen);
    if (!nullFen) {
      latestThreat = null;
      return;
    }

    const cached = threatCache.get(getFenCore(nullFen));
    if (cached) {
      latestThreat = { status: 'ready', line: cached.line, nullFen };
      return;
    }

    latestThreat = { status: 'loading', nullFen };
    pendingThreatFen = nullFen;
  }

  function flushPendingThreat() {
    if (!pendingThreatFen || isPaused || !threatEnabled || !engineReady) return;
    if (isSearching || pendingSearch) return;

    const nullFen = pendingThreatFen;
    pendingThreatFen = null;

    activeThreatSearch = {
      nullFen,
      cacheKey: getFenCore(nullFen),
      sideToMove: nullFen.split(' ')[1] || 'b',
      bestLine: null
    };

    isSearching = true;
    awaitingBestMove = false;

    send('position fen ' + nullFen);
    send('go depth ' + THREAT_DEPTH);
  }

  function parseThreatInfoLine(line) {
    if (!activeThreatSearch || awaitingBestMove) return;
    if (line.includes('upperbound') || line.includes('lowerbound')) return;

    const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
    const rank = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;
    if (rank !== 1) return;

    const depthMatch = line.match(/\bdepth\s+(\d+)/);
    const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
    const pvMatch = line.match(/\bpv\s+(.+)$/);
    if (!depthMatch || !scoreMatch || !pvMatch) return;

    const depth = parseInt(depthMatch[1], 10);
    const pov = activeThreatSearch.sideToMove === 'w' ? 1 : -1;
    activeThreatSearch.bestLine = {
      rank: 1,
      depth,
      scoreType: scoreMatch[1],
      scoreValue: parseInt(scoreMatch[2], 10) * pov,
      uciMoves: pvMatch[1].trim().split(/\s+/)
    };
  }

  function handleThreatBestMove() {
    const finished = activeThreatSearch;
    activeThreatSearch = null;
    isSearching = false;

    if (finished && !awaitingBestMove && finished.bestLine) {
      if (threatCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = threatCache.keys().next().value;
        threatCache.delete(oldest);
      }
      threatCache.set(finished.cacheKey, { line: finished.bestLine });

      if (threatEnabled && latestThreat && latestThreat.nullFen === finished.nullFen) {
        latestThreat = {
          status: 'ready',
          line: finished.bestLine,
          nullFen: finished.nullFen
        };
        renderThreatBar();
        renderArrows();
      }
    }

    awaitingBestMove = false;

    if (pendingSearch && !isPaused) {
      flushPendingSearch();
    } else if (pendingThreatFen && !isPaused) {
      flushPendingThreat();
    }
  }

  // ---- Primary Analysis Request ----

  function requestAnalysis(fen, depth, immediate) {
    if (!fen) return;
    if (fen !== currentFen) {
      expandedRanks.clear();
    }
    currentFen = fen;
    currentTargetDepth = depth;
    hoveredRank = null;
    hoveredThreat = false;

    const cacheKey = getCacheKey(fen);
    const cached = evalCache.get(cacheKey);

    if (cached) {
      latestLines = cloneLines(cached.lines);
      latestTerminal = cached.terminal;
      prepareThreatForCurrentFen();
      renderAll();

      if (cached.terminal) {
        cancelRunningSearch();
        setStatus(cached.terminal.type === 'checkmate' ? 'Checkmate' : 'Draw', 'idle');
        notifyListeners();
        return;
      }

      if (cached.depth >= depth) {
        cancelRunningSearch();
        setStatus((humanMode ? 'Human · ' : 'Cached · ') + 'd' + cached.depth, 'cached');
        notifyListeners();
        if (pendingThreatFen && !isPaused) {
          flushPendingThreat();
        }
        return;
      }
    } else {
      if (optionsDirty) {
        latestLines = [];
        latestTerminal = null;
      }
      prepareThreatForCurrentFen();
      if (optionsDirty) renderAll();
      else renderThreatBar();
    }

    if (isPaused) {
      cancelRunningSearch();
      if (!cached) {
        latestLines = [];
        latestTerminal = null;
        renderAll();
      }
      setStatus('Paused', 'paused');
      return;
    }

    pendingSearch = {
      fen,
      cacheKey,
      depth,
      sideToMove: fen.split(' ')[1] || 'w'
    };

    clearTimeout(debounceTimer);
    if (immediate) {
      flushPendingSearch();
    } else {
      debounceTimer = setTimeout(flushPendingSearch, DEBOUNCE_MS);
    }
  }

  function flushPendingSearch() {
    if (!pendingSearch || isPaused) return;

    if (isSearching) {
      if (!awaitingBestMove) {
        awaitingBestMove = true;
        send('stop');
      }
      return;
    }

    if (optionsDirty) {
      engineReady = false;
      optionsDirty = false;
      setStatus(humanMode ? 'Switching to Human ' + humanElo + '...' : 'Switching to Full Engine...', 'loading');
      sendModeOptions(true);
      return;
    }

    if (!engineReady) return;

    const next = pendingSearch;
    pendingSearch = null;

    activeSearch = {
      fen: next.fen,
      cacheKey: next.cacheKey,
      depth: next.depth,
      sideToMove: next.sideToMove,
      lines: new Map(),
      maxDepthSeen: 0,
      terminal: null
    };

    isSearching = true;
    awaitingBestMove = false;
    setStatus((humanMode ? 'Human ' + humanElo + ' · ' : 'Analyzing · ') + 'd' + next.depth, 'working');

    send('position fen ' + next.fen);
    send('go depth ' + next.depth);
  }

  function cancelRunningSearch() {
    clearTimeout(debounceTimer);
    pendingSearch = null;
    pendingThreatFen = null;
    if (isSearching && !awaitingBestMove) {
      awaitingBestMove = true;
      send('stop');
    }
  }

  // =========================================================================
  // 2. Caching & Helpers
  // =========================================================================

  function getModePrefix() {
    return humanMode ? 'hu' + humanElo : 'sf';
  }

  function getFenCore(fen) {
    return String(fen || '').trim().split(/\s+/).slice(0, 4).join(' ');
  }

  function getCacheKey(fen, prefixOverride) {
    return (prefixOverride || getModePrefix()) + '|' + getFenCore(fen);
  }

  function saveToCache(key, entry) {
    const existing = evalCache.get(key);
    if (existing && existing.depth > entry.depth && !entry.terminal) {
      return;
    }
    if (evalCache.has(key)) evalCache.delete(key);
    evalCache.set(key, entry);

    if (evalCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = evalCache.keys().next().value;
      evalCache.delete(oldestKey);
    }
  }

  function getSortedLines(linesMap) {
    return Array.from(linesMap.values()).sort(function (a, b) {
      return a.rank - b.rank;
    });
  }

  function getCompletedDepth(lines) {
    if (!lines.length) return 0;
    return lines[0].depth || 0;
  }

  function cloneLines(lines) {
    return lines.map(function (l) {
      return {
        rank: l.rank,
        depth: l.depth,
        scoreType: l.scoreType,
        scoreValue: l.scoreValue,
        uciMoves: l.uciMoves.slice()
      };
    });
  }

  function detectTerminalState(fen, scoreType, rawScore) {
    const turn = (fen.split(' ')[1] || 'w');
    if (typeof window.Chess === 'function') {
      try {
        const g = new window.Chess(fen);
        const inMate = typeof g.isCheckmate === 'function' ? g.isCheckmate()
                     : typeof g.in_checkmate === 'function' ? g.in_checkmate() : false;
        if (inMate) {
          return { type: 'checkmate', winner: turn === 'w' ? 'b' : 'w' };
        }
        return { type: 'draw' };
      } catch (_) {}
    }
    if (scoreType === 'mate' && rawScore === 0) {
      return { type: 'checkmate', winner: turn === 'w' ? 'b' : 'w' };
    }
    return { type: 'draw' };
  }

  function getMovingPiece(fen, uci) {
    if (!fen || !uci || uci.length < 2) return null;
    const fromSq = uci.slice(0, 2);

    if (typeof window.Chess === 'function') {
      try {
        const g = new window.Chess(fen);
        const p = g.get(fromSq);
        if (p) return { color: p.color, type: p.type };
      } catch (_) {}
    }

    const ranks = fen.split(' ')[0].split('/');
    const fileIdx = 'abcdefgh'.indexOf(fromSq[0]);
    const rankIdx = 8 - parseInt(fromSq[1], 10);
    if (fileIdx < 0 || rankIdx < 0 || rankIdx > 7 || !ranks[rankIdx]) return null;

    let f = 0;
    for (let i = 0; i < ranks[rankIdx].length; i++) {
      const ch = ranks[rankIdx][i];
      if (ch >= '1' && ch <= '8') {
        f += parseInt(ch, 10);
      } else {
        if (f === fileIdx) {
          return {
            color: ch === ch.toUpperCase() ? 'w' : 'b',
            type: ch.toLowerCase()
          };
        }
        f++;
      }
    }
    return null;
  }

  function canClickPlayEngineMove() {
    if (isPaused || latestTerminal) return false;
    if (document.body.classList.contains('kiyo-training-blind')) return false;
    return Boolean(window.KiyoBoard && typeof window.KiyoBoard.playUciSequence === 'function');
  }

  // =========================================================================
  // 3. Score Formatting & Eval Bar Math
  // =========================================================================

  function formatScore(line) {
    if (!line) return '0.0';
    if (line.scoreType === 'mate') {
      const abs = Math.abs(line.scoreValue);
      return (line.scoreValue >= 0 ? 'M' : '-M') + abs;
    }
    const pawns = line.scoreValue / 100;
    if (Math.abs(pawns) < 0.05) return '0.0';
    return (pawns > 0 ? '+' : '') + pawns.toFixed(1);
  }

  function evalToWhitePercent(line, terminal) {
    if (terminal) {
      if (terminal.type === 'checkmate') {
        return terminal.winner === 'w' ? 100 : 0;
      }
      return 50;
    }
    if (!line) return 50;

    if (line.scoreType === 'mate') {
      return line.scoreValue >= 0 ? 100 : 0;
    }

    const cp = Math.max(-1500, Math.min(1500, line.scoreValue));
    const pct = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
    return Math.max(4, Math.min(96, pct));
  }

  // =========================================================================
  // 4. UCI -> Readable SAN Converter
  // =========================================================================

  function formatPvToSan(fen, uciMoves, maxPlies) {
    const limit = Math.min(uciMoves.length, maxPlies || 14);
    const parts = fen.trim().split(/\s+/);
    let turn = parts[1] || 'w';
    let fullmove = parseInt(parts[5], 10) || 1;

    const sanMoves = convertUciList(fen, uciMoves.slice(0, limit));
    const tokens = [];

    for (let i = 0; i < sanMoves.length; i++) {
      const san = sanMoves[i];
      if (turn === 'w') {
        tokens.push({ num: fullmove + '.', san, isFirst: i === 0, idx: i });
        turn = 'b';
      } else {
        tokens.push({
          num: i === 0 ? fullmove + '...' : '',
          san,
          isFirst: i === 0,
          idx: i
        });
        turn = 'w';
        fullmove++;
      }
    }
    return tokens;
  }

  function convertUciList(fen, uciList) {
    if (typeof window.Chess === 'function') {
      try {
        const game = new window.Chess(fen);
        const out = [];
        for (let i = 0; i < uciList.length; i++) {
          const uci = uciList[i];
          if (!uci || uci.length < 4) break;
          const moveObj = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
          if (uci.length === 5) moveObj.promotion = uci[4].toLowerCase();
          const res = game.move(moveObj);
          if (!res || !res.san) break;
          out.push(res.san);
        }
        if (out.length) return out;
      } catch (_) {}
    }

    return fallbackUciToSan(fen, uciList);
  }

  function fallbackUciToSan(fen, uciList) {
    const board = {};
    const ranks = fen.split(' ')[0].split('/');
    const files = 'abcdefgh';

    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (let i = 0; i < ranks[r].length; i++) {
        const ch = ranks[r][i];
        if (ch >= '1' && ch <= '8') {
          f += parseInt(ch, 10);
        } else {
          board[files[f] + (8 - r)] = ch;
          f++;
        }
      }
    }

    const out = [];
    for (let i = 0; i < uciList.length; i++) {
      const uci = uciList[i];
      if (!uci || uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promo = uci[4] ? uci[4].toUpperCase() : '';
      const piece = board[from];
      if (!piece) {
        out.push(uci);
        continue;
      }

      const upper = piece.toUpperCase();
      const target = board[to];
      let san = '';

      if (upper === 'K' && from === 'e1' && to === 'g1') {
        san = 'O-O';
        board.f1 = board.h1; delete board.h1;
      } else if (upper === 'K' && from === 'e1' && to === 'c1') {
        san = 'O-O-O';
        board.d1 = board.a1; delete board.a1;
      } else if (upper === 'K' && from === 'e8' && to === 'g8') {
        san = 'O-O';
        board.f8 = board.h8; delete board.h8;
      } else if (upper === 'K' && from === 'e8' && to === 'c8') {
        san = 'O-O-O';
        board.d8 = board.a8; delete board.a8;
      } else if (upper === 'P') {
        const isCapture = Boolean(target) || from[0] !== to[0];
        san = (isCapture ? from[0] + 'x' : '') + to + (promo ? '=' + promo : '');
        if (isCapture && !target) {
          delete board[to[0] + from[1]];
        }
      } else {
        san = upper + (target ? 'x' : '') + to;
      }

      board[to] = promo ? (piece === piece.toUpperCase() ? promo : promo.toLowerCase()) : piece;
      delete board[from];
      out.push(san);
    }
    return out;
  }

  // =========================================================================
  // 5. UI Rendering (Eval Bar, Hero, Threat Bar, Clickable Lines, Arrows)
  // =========================================================================

  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    requestAnimationFrame(function () {
      renderScheduled = false;
      renderAll();
      if (activeSearch && activeSearch.maxDepthSeen) {
        setStatus((humanMode ? 'Human ' + humanElo + ' · ' : '') + 'Depth ' + activeSearch.maxDepthSeen + ' / ' + activeSearch.depth, 'working');
      }
      notifyListeners();
    });
  }

  function renderAll() {
    renderEvalBar();
    renderHero();
    renderThreatBar();
    renderLines();
    renderArrows();
  }

  function renderEvalBar() {
    if (!evalBarEl || !evalFillEl || !evalLabelEl) return;

    const topLine = latestLines[0] || null;
    const whitePct = evalToWhitePercent(topLine, latestTerminal);
    const flipped = isBoardFlipped();
    lastFlipped = flipped;

    evalBarEl.classList.toggle('flipped', flipped);
    evalFillEl.style.height = whitePct.toFixed(1) + '%';

    let labelText = '0.0';
    let whiteWinning = true;

    if (latestTerminal) {
      if (latestTerminal.type === 'checkmate') {
        labelText = latestTerminal.winner === 'w' ? '1-0' : '0-1';
        whiteWinning = latestTerminal.winner === 'w';
      } else {
        labelText = '0.0';
        whiteWinning = true;
      }
    } else if (topLine) {
      labelText = formatScore(topLine);
      whiteWinning = topLine.scoreValue >= 0;
    }

    evalLabelEl.textContent = labelText;

    const placeAtBottom = flipped ? !whiteWinning : whiteWinning;
    evalLabelEl.classList.toggle('eval-label-bottom', placeAtBottom);
    evalLabelEl.classList.toggle('eval-label-top', !placeAtBottom);
    evalLabelEl.classList.toggle('eval-on-light', whiteWinning);
    evalLabelEl.classList.toggle('eval-on-dark', !whiteWinning);
  }

  function renderHero() {
    if (!heroCardEl || !heroTagEl || !heroPieceEl || !heroMoveEl || !heroScoreEl) return;

    heroCardEl.classList.toggle('is-human', humanMode);
    heroTagEl.textContent = humanMode ? 'HUMAN · ' + humanElo : 'BEST MOVE';

    if (latestTerminal) {
      heroCardEl.classList.remove('is-clickable');
      heroPieceEl.innerHTML = '';
      heroPieceEl.hidden = true;
      heroMoveEl.textContent = latestTerminal.type === 'checkmate'
        ? (latestTerminal.winner === 'w' ? 'White wins' : 'Black wins')
        : 'Draw';
      heroScoreEl.textContent = latestTerminal.type === 'checkmate'
        ? (latestTerminal.winner === 'w' ? '1-0' : '0-1')
        : '½-½';
      heroScoreEl.className = 'engine-hero-score ' + (
        latestTerminal.type === 'checkmate' && latestTerminal.winner === 'b' ? 'score-black' : 'score-white'
      );
      return;
    }

    const topLine = latestLines[0];
    if (!topLine || !topLine.uciMoves || !topLine.uciMoves.length || !currentFen) {
      heroCardEl.classList.remove('is-clickable');
      heroPieceEl.innerHTML = '';
      heroPieceEl.hidden = true;
      heroMoveEl.textContent = isPaused ? 'Paused' : '—';
      heroScoreEl.textContent = '0.0';
      heroScoreEl.className = 'engine-hero-score score-white';
      return;
    }

    const firstUci = topLine.uciMoves[0];
    const sanList = convertUciList(currentFen, [firstUci]);
    const san = sanList[0] || firstUci;
    const piece = getMovingPiece(currentFen, firstUci);

    if (piece && window.KiyoBoard && typeof window.KiyoBoard.getPieceSvg === 'function') {
      heroPieceEl.innerHTML = window.KiyoBoard.getPieceSvg(piece.color, piece.type);
      heroPieceEl.hidden = false;
    } else {
      heroPieceEl.innerHTML = '';
      heroPieceEl.hidden = true;
    }

    heroCardEl.classList.toggle('is-clickable', canClickPlayEngineMove());
    heroMoveEl.textContent = san;
    heroScoreEl.textContent = formatScore(topLine);
    heroScoreEl.className = 'engine-hero-score ' + (topLine.scoreValue >= 0 ? 'score-white' : 'score-black');
  }

  function renderThreatBar() {
    if (!threatBarEl || !threatMoveEl || !threatScoreEl) return;

    if (!threatEnabled || !latestThreat || isPaused || latestTerminal) {
      threatBarEl.hidden = true;
      return;
    }

    threatBarEl.hidden = false;

    if (latestThreat.status === 'inCheck') {
      threatMoveEl.textContent = 'You are in check — must defend';
      threatScoreEl.textContent = '!';
      return;
    }

    if (latestThreat.status === 'loading' || !latestThreat.line || !latestThreat.line.uciMoves.length) {
      threatMoveEl.textContent = 'Scanning opponent threat…';
      threatScoreEl.textContent = '…';
      return;
    }

    const uci = latestThreat.line.uciMoves[0];
    const sanList = convertUciList(latestThreat.nullFen, [uci]);
    const san = sanList[0] || uci;
    threatMoveEl.textContent = san;
    threatScoreEl.textContent = formatScore(latestThreat.line);
  }

  function renderLines() {
    if (!linesContainerEl) return;

    if (latestTerminal) {
      const msg = latestTerminal.type === 'checkmate'
        ? (latestTerminal.winner === 'w' ? 'Checkmate · White wins' : 'Checkmate · Black wins')
        : 'Draw / Stalemate';
      linesContainerEl.innerHTML = '<div class="engine-empty">' + msg + '</div>';
      return;
    }

    if (!latestLines.length) {
      const emptyMsg = isPaused ? 'Engine paused' : 'Calculating top lines...';
      linesContainerEl.innerHTML = '<div class="engine-empty">' + emptyMsg + '</div>';
      return;
    }

    const fenCoreAtRender = getFenCore(currentFen);
    const frag = document.createDocumentFragment();

    for (let i = 0; i < latestLines.length; i++) {
      const line = latestLines[i];
      const rankIdx = Math.min(line.rank - 1, RANK_COLORS.length - 1);
      const badgeColor = RANK_COLORS[rankIdx].color;
      const scoreText = formatScore(line);
      const isPositive = line.scoreValue >= 0;
      const isExpanded = expandedRanks.has(line.rank);
      const tokens = formatPvToSan(currentFen, line.uciMoves, 14);
      const lineUcis = line.uciMoves.slice();

      const row = document.createElement('div');
      row.className = 'engine-line' + (isExpanded ? ' is-expanded' : '');
      row.dataset.rank = String(line.rank);

      const rankEl = document.createElement('span');
      rankEl.className = 'engine-rank';
      rankEl.style.backgroundColor = badgeColor;
      rankEl.textContent = String(line.rank);

      const scoreEl = document.createElement('span');
      scoreEl.className = 'engine-score ' + (isPositive ? 'score-white' : 'score-black');
      scoreEl.textContent = scoreText;

      const movesEl = document.createElement('div');
      movesEl.className = 'engine-pv';

      for (let t = 0; t < tokens.length; t++) {
        const tok = tokens[t];
        if (tok.num) {
          const numSpan = document.createElement('span');
          numSpan.className = 'pv-num';
          numSpan.textContent = tok.num + ' ';
          movesEl.appendChild(numSpan);
        }
        const moveSpan = document.createElement('span');
        moveSpan.className = tok.isFirst ? 'pv-move pv-best pv-clickable' : 'pv-move pv-clickable';
        moveSpan.textContent = tok.san;
        moveSpan.title = t === 0
          ? 'Click to play ' + tok.san
          : 'Click to play line up to ' + tok.san;

        const targetSlice = lineUcis.slice(0, t + 1);
        moveSpan.addEventListener('click', function (e) {
          e.stopPropagation();
          if (!canClickPlayEngineMove()) return;
          window.KiyoBoard.playUciSequence(targetSlice, fenCoreAtRender);
        });

        movesEl.appendChild(moveSpan);
        movesEl.appendChild(document.createTextNode(' '));
      }

      const chevronEl = document.createElement('span');
      chevronEl.className = 'engine-chevron';
      chevronEl.title = 'Expand or collapse full line';
      chevronEl.setAttribute('aria-hidden', 'true');
      chevronEl.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';

      row.appendChild(rankEl);
      row.appendChild(scoreEl);
      row.appendChild(movesEl);
      row.appendChild(chevronEl);

      row.addEventListener('click', function () {
        if (expandedRanks.has(line.rank)) {
          expandedRanks.delete(line.rank);
          row.classList.remove('is-expanded');
        } else {
          expandedRanks.add(line.rank);
          row.classList.add('is-expanded');
        }
      });

      row.addEventListener('mouseenter', function () {
        hoveredRank = line.rank;
        renderArrows();
      });
      row.addEventListener('mouseleave', function () {
        hoveredRank = null;
        renderArrows();
      });

      frag.appendChild(row);
    }

    linesContainerEl.innerHTML = '';
    linesContainerEl.appendChild(frag);
  }

  function renderArrows() {
    if (!window.KiyoBoard || typeof window.KiyoBoard.setArrows !== 'function') return;

    if (latestTerminal) {
      window.KiyoBoard.setArrows([]);
      return;
    }

    const arrows = [];
    const hasThreatArrow =
      threatEnabled &&
      !isPaused &&
      latestThreat &&
      latestThreat.status === 'ready' &&
      latestThreat.line &&
      latestThreat.line.uciMoves &&
      latestThreat.line.uciMoves[0] &&
      latestThreat.line.uciMoves[0].length >= 4;

    if (!hoveredThreat && latestLines.length) {
      const ordered = latestLines.slice().reverse();
      for (let i = 0; i < ordered.length; i++) {
        const line = ordered[i];
        const firstUci = line.uciMoves && line.uciMoves[0];
        if (!firstUci || firstUci.length < 4) continue;
        if (hoveredRank !== null && line.rank !== hoveredRank) continue;

        const style = RANK_COLORS[Math.min(line.rank - 1, RANK_COLORS.length - 1)];
        arrows.push({
          from: firstUci.slice(0, 2),
          to: firstUci.slice(2, 4),
          color: style.color,
          opacity: hoveredRank === line.rank ? 0.96 : style.opacity,
          rank: line.rank,
          label: String(line.rank)
        });
      }
    }

    if (hasThreatArrow && hoveredRank === null) {
      const tUci = latestThreat.line.uciMoves[0];
      arrows.push({
        from: tUci.slice(0, 2),
        to: tUci.slice(2, 4),
        color: '#d93b3b',
        opacity: hoveredThreat ? 0.98 : 0.88,
        dashed: true,
        label: '!'
      });
    }

    window.KiyoBoard.setArrows(arrows);
  }

  // =========================================================================
  // 6. Panel Construction & Controls
  // =========================================================================

  function buildEnginePanel() {
    panelEl = document.getElementById('engine-panel');
    evalBarEl = document.getElementById('eval-bar');
    evalFillEl = document.getElementById('eval-fill');
    evalLabelEl = document.getElementById('eval-label');

    if (!panelEl) return;

    const eloOptionsHtml = HUMAN_ELOS.map(function (elo) {
      return '<option value="' + elo + '"' + (elo === humanElo ? ' selected' : '') + '>' + elo + '</option>';
    }).join('');

    panelEl.innerHTML = [
      '<div class="engine-header">',
      '  <div class="engine-title-wrap">',
      '    <span class="engine-dot" id="engine-status-dot"></span>',
      '    <span class="engine-title">Stockfish 19</span>',
      '    <span class="engine-status" id="engine-status-text">Initializing...</span>',
      '  </div>',
      '  <div class="engine-actions">',
      '    <button type="button" class="engine-btn engine-btn-secondary' + (threatEnabled ? ' is-threat-on' : '') + '" id="engine-threat-btn" title="Show opponent\'s best threat if you pass">Threat</button>',
      '    <button type="button" class="engine-btn engine-btn-secondary" id="engine-pause-btn" title="Pause or resume engine">Pause</button>',
      '  </div>',
      '</div>',

      '<div class="engine-hero' + (humanMode ? ' is-human' : '') + '" id="engine-hero" title="Click to play best move on the board">',
      '  <span class="engine-hero-tag" id="engine-hero-tag">' + (humanMode ? 'HUMAN · ' + humanElo : 'BEST MOVE') + '</span>',
      '  <div class="engine-hero-body">',
      '    <div class="engine-hero-move-wrap">',
      '      <span class="engine-hero-piece" id="engine-hero-piece" hidden></span>',
      '      <span class="engine-hero-move" id="engine-hero-move">—</span>',
      '    </div>',
      '    <span class="engine-hero-score score-white" id="engine-hero-score">0.0</span>',
      '  </div>',
      '</div>',

      '<div class="engine-threat-bar" id="engine-threat-bar" hidden title="Hover to spotlight opponent\'s threat arrow">',
      '  <div class="engine-threat-left">',
      '    <span class="engine-threat-badge">THREAT</span>',
      '    <span class="engine-threat-move" id="engine-threat-move">—</span>',
      '  </div>',
      '  <span class="engine-threat-score" id="engine-threat-score">0.0</span>',
      '</div>',

      '<div class="engine-depth-row">',
      '  <input type="range" id="engine-depth-slider" class="engine-slider" min="' + MIN_DEPTH + '" max="' + MAX_SLIDER_DEPTH + '" value="' + DEFAULT_DEPTH + '" step="1" aria-label="Search depth">',
      '  <span class="engine-depth-pill" id="engine-depth-value" title="Target depth">' + DEFAULT_DEPTH + '</span>',
      '  <button type="button" class="engine-boost-mini" id="engine-boost-btn" title="Deepen current position by +3 plies">+3</button>',
      '</div>',

      '<div class="engine-lines" id="engine-lines">',
      '  <div class="engine-empty">Starting engine...</div>',
      '</div>',

      '<div class="engine-human-row' + (humanMode ? ' is-active' : '') + '" id="engine-human-row">',
      '  <label class="engine-human-left" for="engine-human-toggle">',
      '    <span class="engine-human-icon" aria-hidden="true">',
      '      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">',
      '        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>',
      '        <circle cx="12" cy="7" r="4"></circle>',
      '      </svg>',
      '    </span>',
      '    <span class="engine-switch">',
      '      <input type="checkbox" id="engine-human-toggle"' + (humanMode ? ' checked' : '') + ' />',
      '      <span class="engine-switch-track"></span>',
      '    </span>',
      '    <span class="engine-human-label">Human moves</span>',
      '  </label>',
      '  <select id="engine-human-elo" class="engine-human-select" title="Human suggestion Elo">' + eloOptionsHtml + '</select>',
      '</div>'
    ].join('');

    statusDotEl = document.getElementById('engine-status-dot');
    statusTextEl = document.getElementById('engine-status-text');
    depthSliderEl = document.getElementById('engine-depth-slider');
    depthValueEl = document.getElementById('engine-depth-value');
    boostBtnEl = document.getElementById('engine-boost-btn');
    pauseBtnEl = document.getElementById('engine-pause-btn');
    threatBtnEl = document.getElementById('engine-threat-btn');
    linesContainerEl = document.getElementById('engine-lines');

    heroCardEl = document.getElementById('engine-hero');
    heroTagEl = document.getElementById('engine-hero-tag');
    heroPieceEl = document.getElementById('engine-hero-piece');
    heroMoveEl = document.getElementById('engine-hero-move');
    heroScoreEl = document.getElementById('engine-hero-score');

    threatBarEl = document.getElementById('engine-threat-bar');
    threatMoveEl = document.getElementById('engine-threat-move');
    threatScoreEl = document.getElementById('engine-threat-score');

    humanRowEl = document.getElementById('engine-human-row');
    humanToggleEl = document.getElementById('engine-human-toggle');
    humanEloSelectEl = document.getElementById('engine-human-elo');

    // Hovering Hero card spotlights #1 arrow; clicking plays #1 best move immediately
    heroCardEl.addEventListener('mouseenter', function () {
      if (latestLines.length) {
        hoveredRank = 1;
        renderArrows();
      }
    });
    heroCardEl.addEventListener('mouseleave', function () {
      hoveredRank = null;
      renderArrows();
    });
    heroCardEl.addEventListener('click', function () {
      if (!canClickPlayEngineMove() || !latestLines.length || !currentFen) return;
      const firstUci = latestLines[0].uciMoves && latestLines[0].uciMoves[0];
      if (firstUci) {
        window.KiyoBoard.playUciSequence([firstUci], getFenCore(currentFen));
      }
    });

    // Hovering Threat bar spotlights the red threat arrow
    threatBarEl.addEventListener('mouseenter', function () {
      hoveredThreat = true;
      renderArrows();
    });
    threatBarEl.addEventListener('mouseleave', function () {
      hoveredThreat = false;
      renderArrows();
    });

    // Threat toggle button
    threatBtnEl.addEventListener('click', function () {
      threatEnabled = !threatEnabled;
      threatBtnEl.classList.toggle('is-threat-on', threatEnabled);
      try { localStorage.setItem(STORAGE_THREAT_MODE, String(threatEnabled)); } catch (_) {}

      prepareThreatForCurrentFen();
      renderThreatBar();
      renderArrows();

      if (threatEnabled && pendingThreatFen && !isPaused) {
        flushPendingThreat();
      }
    });

    // Depth slider
    depthSliderEl.addEventListener('input', function () {
      baseDepth = parseInt(depthSliderEl.value, 10);
      depthValueEl.textContent = String(baseDepth);
    });

    depthSliderEl.addEventListener('change', function () {
      baseDepth = parseInt(depthSliderEl.value, 10);
      depthValueEl.textContent = String(baseDepth);
      if (currentFen) {
        requestAnalysis(currentFen, getEffectiveDepth(baseDepth, false), true);
      }
    });

    // +3 Boost button
    boostBtnEl.addEventListener('click', function () {
      if (!currentFen || latestTerminal) return;
      if (isPaused) togglePause(false);

      const cached = evalCache.get(getCacheKey(currentFen));
      const base = Math.max(currentTargetDepth, cached ? cached.depth : getEffectiveDepth(baseDepth, false));
      const maxCap = humanMode ? 18 : MAX_BOOST_DEPTH;
      const boosted = Math.min(maxCap, base + BOOST_STEP);
      if (boosted <= currentTargetDepth && cached && cached.depth >= maxCap) {
        setStatus('Max depth (' + maxCap + ')', 'cached');
        return;
      }

      depthValueEl.textContent = boosted + '↑';
      requestAnalysis(currentFen, boosted, true);
    });

    // Pause / Resume toggle
    pauseBtnEl.addEventListener('click', function () {
      togglePause(!isPaused);
    });

    // Human Mode toggle & Elo selector
    function handleHumanModeChange() {
      humanMode = Boolean(humanToggleEl.checked);
      humanElo = parseInt(humanEloSelectEl.value, 10) || 1400;
      humanRowEl.classList.toggle('is-active', humanMode);

      try {
        localStorage.setItem(STORAGE_HUMAN_MODE, String(humanMode));
        localStorage.setItem(STORAGE_HUMAN_ELO, String(humanElo));
      } catch (_) {}

      optionsDirty = true;
      expandedRanks.clear();

      if (currentFen) {
        const target = getEffectiveDepth(baseDepth, false);
        depthValueEl.textContent = String(humanMode ? target : baseDepth);
        requestAnalysis(currentFen, target, true);
      } else {
        renderHero();
      }
    }

    humanToggleEl.addEventListener('change', handleHumanModeChange);
    humanEloSelectEl.addEventListener('change', function () {
      humanElo = parseInt(humanEloSelectEl.value, 10) || 1400;
      try { localStorage.setItem(STORAGE_HUMAN_ELO, String(humanElo)); } catch (_) {}
      if (!humanMode) {
        humanToggleEl.checked = true;
      }
      handleHumanModeChange();
    });
  }

  function togglePause(nextPaused) {
    isPaused = nextPaused;
    if (pauseBtnEl) {
      pauseBtnEl.textContent = isPaused ? 'Resume' : 'Pause';
      pauseBtnEl.classList.toggle('is-paused', isPaused);
    }

    if (isPaused) {
      cancelRunningSearch();
      renderHero();
      renderThreatBar();
      renderLines();
      renderArrows();
      setStatus('Paused', 'paused');
    } else if (currentFen) {
      requestAnalysis(currentFen, getEffectiveDepth(baseDepth, false), true);
    }
  }

  function setStatus(text, mode) {
    if (statusTextEl) statusTextEl.textContent = text;
    if (statusDotEl) {
      statusDotEl.className = 'engine-dot dot-' + (mode || 'idle');
    }
  }

  // =========================================================================
  // 7. Board Integration & Flip Watcher
  // =========================================================================

  function isBoardFlipped() {
    if (window.KiyoBoard && typeof window.KiyoBoard.isFlipped === 'function') {
      return Boolean(window.KiyoBoard.isFlipped());
    }
    return false;
  }

  function syncFlipIfNeeded() {
    const flipped = isBoardFlipped();
    if (flipped !== lastFlipped) {
      renderEvalBar();
    }
  }

  function notifyListeners() {
    const payload = {
      fen: currentFen,
      lines: cloneLines(latestLines),
      terminal: latestTerminal,
      humanMode: humanMode,
      humanElo: humanElo
    };
    updateListeners.forEach(function (cb) {
      try { cb(payload); } catch (_) {}
    });
  }

  function connectBoard() {
    if (!window.KiyoBoard) return false;

    window.KiyoBoard.onPositionChange(function () {
      const fen = window.KiyoBoard.getFen();
      const target = getEffectiveDepth(baseDepth, false);
      if (depthValueEl) depthValueEl.textContent = String(humanMode ? target : baseDepth);
      syncFlipIfNeeded();
      requestAnalysis(fen, target, false);
    });

    document.addEventListener('click', function () {
      requestAnimationFrame(syncFlipIfNeeded);
    });
    document.addEventListener('keydown', function () {
      requestAnimationFrame(syncFlipIfNeeded);
    });

    const initialFen = window.KiyoBoard.getFen();
    if (initialFen) {
      currentFen = initialFen;
      renderEvalBar();
      renderHero();
      requestAnalysis(initialFen, getEffectiveDepth(baseDepth, false), true);
    }
    return true;
  }

  function boot() {
    buildEnginePanel();
    initWorker();

    if (!connectBoard()) {
      let attempts = 0;
      const waitTimer = setInterval(function () {
        attempts++;
        if (connectBoard() || attempts > 40) {
          clearInterval(waitTimer);
        }
      }, 50);
    }
  }

  // Expose public API
  window.KiyoEngine = {
    analyze: function (fen, depth) {
      requestAnalysis(
        fen || (window.KiyoBoard && window.KiyoBoard.getFen()),
        depth || getEffectiveDepth(baseDepth, false),
        true
      );
    },
    pause: function () { togglePause(true); },
    resume: function () { togglePause(false); },
    isPaused: function () { return isPaused; },
    isHumanMode: function () { return humanMode; },
    getHumanElo: function () { return humanElo; },
    isThreatEnabled: function () { return threatEnabled; },
    syncFlip: syncFlipIfNeeded,
    getCachedEval: function (fen) {
      return evalCache.get(getCacheKey(fen)) || evalCache.get(getCacheKey(fen, 'sf')) || null;
    },
    clearCache: function () {
      evalCache.clear();
      threatCache.clear();
    },
    onUpdate: function (cb) {
      if (typeof cb === 'function') updateListeners.add(cb);
      return function () { updateListeners.delete(cb); };
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
