/**
 * Kiyo's Chess World — Phase 1B
 * Stockfish 19 (lite-single WASM) Web Worker Engine Controller
 * Exposes window.KiyoEngine for future phases (Game Review, Accuracy, etc.)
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
  const MAX_CACHE_ENTRIES = 500;
  const DEBOUNCE_MS = 55;

  // Warm matte palette for Top 3 arrows & PV rank badges
  const RANK_COLORS = [
    { color: '#5b8c61', opacity: 0.88 }, // #1 Best: Matte Sage Green
    { color: '#c8874b', opacity: 0.72 }, // #2 Good: Warm Terracotta Amber
    { color: '#6b8aa3', opacity: 0.58 }  // #3 Alt:  Dusty Slate Blue
  ];

  // --- State ---
  let worker = null;
  let engineReady = false;
  let isSearching = false;
  let awaitingBestMove = false;
  let isPaused = false;

  let baseDepth = DEFAULT_DEPTH;
  let currentTargetDepth = DEFAULT_DEPTH;
  let currentFen = null;
  let activeSearch = null;
  let pendingSearch = null;
  let debounceTimer = null;
  let renderScheduled = false;

  let latestLines = [];
  let latestTerminal = null; // { type: 'checkmate' | 'draw', winner?: 'w' | 'b' }
  let hoveredRank = null;
  let lastFlipped = false;

  // Map<cacheKey, { depth, lines, terminal }>
  const evalCache = new Map();
  const updateListeners = new Set();

  // DOM refs
  let evalBarEl, evalFillEl, evalLabelEl, panelEl;
  let statusDotEl, statusTextEl, depthSliderEl, depthValueEl;
  let boostBtnEl, pauseBtnEl, linesContainerEl;

  // =========================================================================
  // 1. UCI / Worker Lifecycle
  // =========================================================================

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
      send('setoption name MultiPV value ' + MULTI_PV);
      send('setoption name Hash value 32');
      send('isready');
      return;
    }

    if (line === 'readyok') {
      engineReady = true;
      setStatus('Ready', 'idle');
      if (pendingSearch && !isPaused) {
        flushPendingSearch();
      } else if (currentFen && !isPaused) {
        requestAnalysis(currentFen, currentTargetDepth, false);
      }
      return;
    }

    if (line.startsWith('info ')) {
      parseInfoLine(line);
      return;
    }

    if (line.startsWith('bestmove')) {
      handleBestMove(line);
    }
  }

  function parseInfoLine(line) {
    if (!activeSearch || awaitingBestMove) return;

    // Ignore bound estimates & currmove noise so the eval bar doesn't flicker
    if (line.includes('upperbound') || line.includes('lowerbound')) return;

    const depthMatch = line.match(/\bdepth\s+(\d+)/);
    const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
    const pvMatch = line.match(/\bpv\s+(.+)$/);

    if (!depthMatch || !scoreMatch) return;

    const depth = parseInt(depthMatch[1], 10);
    const scoreType = scoreMatch[1];
    const rawScore = parseInt(scoreMatch[2], 10);

    // Handle terminal positions (mate 0 / draw)
    if (depth === 0 && !pvMatch) {
      activeSearch.terminal = detectTerminalState(activeSearch.fen, scoreType, rawScore);
      return;
    }

    if (!pvMatch) return;

    const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
    const rank = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;
    if (rank > MULTI_PV) return;

    // Convert side-to-move score to White's perspective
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

    // Snapshot & schedule smooth UI refresh
    const sorted = getSortedLines(activeSearch.lines);
    latestLines = sorted;
    latestTerminal = null;

    // Save intermediate progress once past shallow depths
    if (depth >= 8 && rank === 1) {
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
        setStatus('Depth ' + finalDepth, 'idle');
        notifyListeners();
      }
    }

    activeSearch = null;
    awaitingBestMove = false;

    if (pendingSearch && !isPaused) {
      flushPendingSearch();
    } else if (isPaused) {
      setStatus('Paused', 'paused');
    }
  }

  function requestAnalysis(fen, depth, immediate) {
    if (!fen) return;
    currentFen = fen;
    currentTargetDepth = depth;
    hoveredRank = null;

    const cacheKey = getCacheKey(fen);
    const cached = evalCache.get(cacheKey);

    // 1. Instant cache hit rendering
    if (cached) {
      latestLines = cloneLines(cached.lines);
      latestTerminal = cached.terminal;
      renderAll();

      if (cached.terminal) {
        cancelRunningSearch();
        setStatus(cached.terminal.type === 'checkmate' ? 'Checkmate' : 'Draw', 'idle');
        notifyListeners();
        return;
      }

      if (cached.depth >= depth) {
        cancelRunningSearch();
        setStatus('Cached · d' + cached.depth, 'cached');
        notifyListeners();
        return;
      }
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

    // 2. Queue deeper/fresh search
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
    if (!engineReady || !pendingSearch || isPaused) return;

    if (isSearching) {
      if (!awaitingBestMove) {
        awaitingBestMove = true;
        send('stop');
      }
      return;
    }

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
    setStatus('Analyzing (d' + next.depth + ')...', 'working');

    send('position fen ' + next.fen);
    send('go depth ' + next.depth);
  }

  function cancelRunningSearch() {
    clearTimeout(debounceTimer);
    pendingSearch = null;
    if (isSearching && !awaitingBestMove) {
      awaitingBestMove = true;
      send('stop');
    }
  }

  // =========================================================================
  // 2. Caching & Helpers
  // =========================================================================

  function getCacheKey(fen) {
    // Board + turn + castling + en passant (handles transpositions)
    return fen.trim().split(/\s+/).slice(0, 4).join(' ');
  }

  function saveToCache(key, entry) {
    const existing = evalCache.get(key);
    if (existing && existing.depth > entry.depth && !entry.terminal) {
      return; // Never overwrite a deeper cached analysis with a shallower one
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

    // Smooth Lichess-style win probability sigmoid
    const cp = Math.max(-1500, Math.min(1500, line.scoreValue));
    const pct = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
    return Math.max(4, Math.min(96, pct));
  }

  // =========================================================================
  // 4. UCI -> Readable SAN Converter (uses chess.js, with pure-JS fallback)
  // =========================================================================

  function formatPvToSan(fen, uciMoves, maxPlies) {
    const limit = Math.min(uciMoves.length, maxPlies || 10);
    const parts = fen.trim().split(/\s+/);
    let turn = parts[1] || 'w';
    let fullmove = parseInt(parts[5], 10) || 1;

    const sanMoves = convertUciList(fen, uciMoves.slice(0, limit));
    const tokens = [];

    for (let i = 0; i < sanMoves.length; i++) {
      const san = sanMoves[i];
      if (turn === 'w') {
        tokens.push({ num: fullmove + '.', san, isFirst: i === 0 });
        turn = 'b';
      } else {
        tokens.push({
          num: i === 0 ? fullmove + '...' : '',
          san,
          isFirst: i === 0
        });
        turn = 'w';
        fullmove++;
      }
    }
    return tokens;
  }

  function convertUciList(fen, uciList) {
    // Primary: exact SAN using chess.js (supports both v0.10.x and v1.x)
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

    // Fallback: lightweight FEN board tracker if Chess isn't global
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
        // Handle en passant captured pawn cleanup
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
  // 5. UI Rendering (Eval Bar, Engine Card, Board Arrows)
  // =========================================================================

  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    requestAnimationFrame(function () {
      renderScheduled = false;
      renderAll();
      if (activeSearch && activeSearch.maxDepthSeen) {
        setStatus('Depth ' + activeSearch.maxDepthSeen + ' / ' + activeSearch.depth, 'working');
      }
      notifyListeners();
    });
  }

  function renderAll() {
    renderEvalBar();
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

    // Determine text & winning side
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

    // Anchor label on the winning side with contrasting text color
    const placeAtBottom = flipped ? !whiteWinning : whiteWinning;
    evalLabelEl.classList.toggle('eval-label-bottom', placeAtBottom);
    evalLabelEl.classList.toggle('eval-label-top', !placeAtBottom);
    evalLabelEl.classList.toggle('eval-on-light', whiteWinning);
    evalLabelEl.classList.toggle('eval-on-dark', !whiteWinning);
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

    const frag = document.createDocumentFragment();

    for (let i = 0; i < latestLines.length; i++) {
      const line = latestLines[i];
      const rankIdx = Math.min(line.rank - 1, RANK_COLORS.length - 1);
      const badgeColor = RANK_COLORS[rankIdx].color;
      const scoreText = formatScore(line);
      const isPositive = line.scoreValue >= 0;
      const tokens = formatPvToSan(currentFen, line.uciMoves, 10);

      const row = document.createElement('div');
      row.className = 'engine-line';
      row.dataset.rank = String(line.rank);

      // Rank pill
      const rankEl = document.createElement('span');
      rankEl.className = 'engine-rank';
      rankEl.style.backgroundColor = badgeColor;
      rankEl.textContent = String(line.rank);

      // Eval score badge
      const scoreEl = document.createElement('span');
      scoreEl.className = 'engine-score ' + (isPositive ? 'score-white' : 'score-black');
      scoreEl.textContent = scoreText;

      // Readable SAN move list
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
        moveSpan.className = tok.isFirst ? 'pv-move pv-best' : 'pv-move';
        moveSpan.textContent = tok.san + ' ';
        movesEl.appendChild(moveSpan);
      }

      row.appendChild(rankEl);
      row.appendChild(scoreEl);
      row.appendChild(movesEl);

      // Hovering a PV line spotlights its arrow on the board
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

    if (latestTerminal || !latestLines.length) {
      window.KiyoBoard.setArrows([]);
      return;
    }

    const arrows = [];
    // Push lower ranks first so #1 renders cleanly on top if arrows overlap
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
        opacity: hoveredRank === line.rank ? 0.95 : style.opacity,
        rank: line.rank,
        label: String(line.rank)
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

    panelEl.innerHTML = [
      '<div class="engine-header">',
      '  <div class="engine-title-wrap">',
      '    <span class="engine-dot" id="engine-status-dot"></span>',
      '    <span class="engine-title">Stockfish 19</span>',
      '    <span class="engine-status" id="engine-status-text">Initializing...</span>',
      '  </div>',
      '  <div class="engine-actions">',
      '    <button type="button" class="engine-btn" id="engine-boost-btn" title="Deepen current position by +3 plies">+3 Boost</button>',
      '    <button type="button" class="engine-btn engine-btn-secondary" id="engine-pause-btn" title="Pause or resume engine">Pause</button>',
      '  </div>',
      '</div>',
      '<div class="engine-depth-row">',
      '  <label for="engine-depth-slider" class="engine-depth-label">Depth</label>',
      '  <input type="range" id="engine-depth-slider" class="engine-slider" min="' + MIN_DEPTH + '" max="' + MAX_SLIDER_DEPTH + '" value="' + DEFAULT_DEPTH + '" step="1">',
      '  <span class="engine-depth-value" id="engine-depth-value">' + DEFAULT_DEPTH + '</span>',
      '</div>',
      '<div class="engine-lines" id="engine-lines">',
      '  <div class="engine-empty">Starting engine...</div>',
      '</div>'
    ].join('');

    statusDotEl = document.getElementById('engine-status-dot');
    statusTextEl = document.getElementById('engine-status-text');
    depthSliderEl = document.getElementById('engine-depth-slider');
    depthValueEl = document.getElementById('engine-depth-value');
    boostBtnEl = document.getElementById('engine-boost-btn');
    pauseBtnEl = document.getElementById('engine-pause-btn');
    linesContainerEl = document.getElementById('engine-lines');

    // Depth slider
    depthSliderEl.addEventListener('input', function () {
      baseDepth = parseInt(depthSliderEl.value, 10);
      depthValueEl.textContent = String(baseDepth);
    });

    depthSliderEl.addEventListener('change', function () {
      baseDepth = parseInt(depthSliderEl.value, 10);
      depthValueEl.textContent = String(baseDepth);
      if (currentFen) {
        requestAnalysis(currentFen, baseDepth, true);
      }
    });

    // +3 Boost button (deepens current position only; resets to baseDepth on next move)
    boostBtnEl.addEventListener('click', function () {
      if (!currentFen || latestTerminal) return;
      if (isPaused) togglePause(false);

      const cached = evalCache.get(getCacheKey(currentFen));
      const base = Math.max(currentTargetDepth, cached ? cached.depth : baseDepth);
      const boosted = Math.min(MAX_BOOST_DEPTH, base + BOOST_STEP);
      if (boosted <= currentTargetDepth && cached && cached.depth >= MAX_BOOST_DEPTH) {
        setStatus('Max depth (' + MAX_BOOST_DEPTH + ')', 'cached');
        return;
      }

      depthValueEl.textContent = baseDepth + ' → ' + boosted;
      requestAnalysis(currentFen, boosted, true);
    });

    // Pause / Resume toggle
    pauseBtnEl.addEventListener('click', function () {
      togglePause(!isPaused);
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
      setStatus('Paused', 'paused');
    } else if (currentFen) {
      requestAnalysis(currentFen, currentTargetDepth, true);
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
      terminal: latestTerminal
    };
    updateListeners.forEach(function (cb) {
      try { cb(payload); } catch (_) {}
    });
  }

  function connectBoard() {
    if (!window.KiyoBoard) return false;

    window.KiyoBoard.onPositionChange(function () {
      const fen = window.KiyoBoard.getFen();
      if (depthValueEl) depthValueEl.textContent = String(baseDepth);
      syncFlipIfNeeded();
      requestAnalysis(fen, baseDepth, false);
    });

    // Catch board flips even if flip doesn't fire onPositionChange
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
      requestAnalysis(initialFen, baseDepth, true);
    }
    return true;
  }

  function boot() {
    buildEnginePanel();
    initWorker();

    if (!connectBoard()) {
      // Handle case where board.js loads as a deferred module slightly later
      let attempts = 0;
      const waitTimer = setInterval(function () {
        attempts++;
        if (connectBoard() || attempts > 40) {
          clearInterval(waitTimer);
        }
      }, 50);
    }
  }

  // Expose public API for upcoming phases (Opening Book, Game Review, Accuracy)
  window.KiyoEngine = {
    analyze: function (fen, depth) {
      requestAnalysis(fen || (window.KiyoBoard && window.KiyoBoard.getFen()), depth || baseDepth, true);
    },
    pause: function () { togglePause(true); },
    resume: function () { togglePause(false); },
    isPaused: function () { return isPaused; },
    syncFlip: syncFlipIfNeeded,
    getCachedEval: function (fen) {
      return evalCache.get(getCacheKey(fen)) || null;
    },
    clearCache: function () { evalCache.clear(); },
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
