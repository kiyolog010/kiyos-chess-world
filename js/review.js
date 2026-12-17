/* ============================================================================
   Kiyo's Chess World — js/review.js
   Phase 3 + Zero-Lag Live Grading + Crisp Vector Stamps:
     - O(1) Move-List Stamping & Book-Ply Caching (eliminates drop freeze)
     - Instant Move Classification on every move (Board + Move List + Live Bar)
     - Full Game Review (Accuracy %, Eval Graph, Key Moments, Tally)
     - Blind-Mode Safe Live Toggle (never overwrites saved Live preference)
   Exposes: window.KiyoReview
   ============================================================================ */

(function () {
  'use strict';

  // Keep #move-list auto-scrolling inside the box so the main page never jumps
  if (typeof Element !== 'undefined' && Element.prototype && Element.prototype.scrollIntoView) {
    const nativeScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () {
      const moveList = this && typeof this.closest === 'function' ? this.closest('#move-list') : null;
      if (moveList) {
        const listRect = moveList.getBoundingClientRect();
        const elRect = this.getBoundingClientRect();
        if (elRect.top < listRect.top) {
          moveList.scrollTop -= (listRect.top - elRect.top) + 6;
        } else if (elRect.bottom > listRect.bottom) {
          moveList.scrollTop += (elRect.bottom - listRect.bottom) + 6;
        }
        return;
      }
      return nativeScrollIntoView.apply(this, arguments);
    };
  }

  const STORAGE_LIVE_KEY = 'kiyo_live_badges';
  const LIVE_DEPTH = 10;
  const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  const CLASS_META = {
    brilliant:  { label: 'Brilliant',  symbol: '!!', short: '!!', order: 1 },
    great:      { label: 'Great',      symbol: '!',  short: '!',  order: 2 },
    best:       { label: 'Best',       symbol: '★',  short: '★',  order: 3 },
    excellent:  { label: 'Excellent',  symbol: '✓',  short: '✓',  order: 4 },
    good:       { label: 'Good',       symbol: '•',  short: '•',  order: 5 },
    book:       { label: 'Book',       symbol: 'BK', short: 'B',  order: 6 },
    inaccuracy: { label: 'Inaccuracy', symbol: '?!', short: '?!', order: 7 },
    mistake:    { label: 'Mistake',    symbol: '?',  short: '?',  order: 8 },
    blunder:    { label: 'Blunder',    symbol: '??', short: '??', order: 9 }
  };

  // High-contrast crisp vector icons for Board Stamps, Move List & Coach Box
  const CLASS_SVGS = {
    brilliant:
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<rect x="5.2" y="3.5" width="3.8" height="10.8" rx="1.9" fill="currentColor"/>' +
      '<circle cx="7.1" cy="18.3" r="2.2" fill="currentColor"/>' +
      '<rect x="14.8" y="3.5" width="3.8" height="10.8" rx="1.9" fill="currentColor"/>' +
      '<circle cx="16.7" cy="18.3" r="2.2" fill="currentColor"/>' +
      '</svg>',
    great:
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<rect x="9.8" y="3.2" width="4.4" height="11.4" rx="2.2" fill="currentColor"/>' +
      '<circle cx="12" cy="18.6" r="2.4" fill="currentColor"/>' +
      '</svg>',
    best:
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M12 2.8l2.75 5.56 6.14.9-4.44 4.32 1.05 6.12L12 16.8l-5.5 2.9 1.05-6.12-4.44-4.32 6.14-.9L12 2.8z" fill="currentColor"/>' +
      '</svg>',
    excellent:
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M6 14.2L12 8.2l6 6" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M6 18.8l6-4.4 6 4.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.72"/>' +
      '</svg>',
    good:
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M5.5 12.8l4.4 4.4 8.6-9.2" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>',
    book:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>' +
      '<path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>' +
      '</svg>',
    inaccuracy:
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<text x="12" y="17.2" text-anchor="middle" fill="currentColor" font-size="14.5" font-weight="900" font-family="Plus Jakarta Sans, system-ui, sans-serif">?!</text>' +
      '</svg>',
    mistake:
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<text x="12" y="17.8" text-anchor="middle" fill="currentColor" font-size="16.5" font-weight="900" font-family="Plus Jakarta Sans, system-ui, sans-serif">?</text>' +
      '</svg>',
    blunder:
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<text x="12" y="17.2" text-anchor="middle" fill="currentColor" font-size="14" font-weight="900" font-family="Plus Jakarta Sans, system-ui, sans-serif">??</text>' +
      '</svg>'
  };

  function getClassIconHtml(classification) {
    return CLASS_SVGS[classification] || escapeHtml((CLASS_META[classification] && CLASS_META[classification].symbol) || '');
  }

  const KEY_CLASSES = new Set(['brilliant', 'great', 'mistake', 'blunder']);
  const STANDARD_START_KEY = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

  // Full Game Review state
  let reviewWorker = null;
  let isScanning = false;
  let cancelRequested = false;
  let activeReport = null;
  let moveListObserver = null;
  let isStampingMoves = false;
  let stampRaf = 0;
  let isDraggingGraph = false;
  const completeListeners = new Set();

  // Live Move Grading state
  let liveEnabled = localStorage.getItem(STORAGE_LIVE_KEY) !== 'false';
  let liveWorker = null;
  let liveWorkerInitPromise = null;
  let liveQueue = Promise.resolve();
  let liveRequestId = 0;
  let liveDebounceTimer = null;
  let activeLiveEvalAbort = null;

  // Caches for instant O(1) lookup without replaying the whole game
  const liveEvalCache = new Map();
  const liveMoveCache = new Map();
  let cachedBookKey = '';
  let cachedBookPlies = new Set();
  let lastBoardState = { fen: '', ply: 0, sansLen: 0 };
  const customMoveByPly = new Map();

  // ---- Math & Chess Helpers ----

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fenKey(fen) {
    if (!fen || typeof fen !== 'string') return '';
    return fen.trim().split(/\s+/).slice(0, 4).join(' ');
  }

  function extractSans(history) {
    if (!Array.isArray(history)) return [];
    return history
      .map((item) => (typeof item === 'string' ? item : item && item.san ? item.san : ''))
      .filter(Boolean);
  }

  function isStandardGame() {
    if (!window.KiyoBoard || typeof window.KiyoBoard.getStartFen !== 'function') return true;
    return fenKey(window.KiyoBoard.getStartFen()) === STANDARD_START_KEY;
  }

  // O(1) move metadata extraction directly from chess.js v1.x verbose history objects
  function getFastMoveAt(history, idx) {
    if (!Array.isArray(history) || idx < 0 || idx >= history.length) return null;
    const m = history[idx];
    if (m && typeof m === 'object' && m.from && m.to && m.before && m.after) {
      return {
        ply: idx + 1,
        san: m.san,
        from: m.from,
        to: m.to,
        color: m.color,
        piece: m.piece,
        captured: m.captured || null,
        promotion: m.promotion || null,
        uci: `${m.from}${m.to}${m.promotion || ''}`,
        fenBefore: m.before,
        fenAfter: m.after
      };
    }
    return null;
  }

  // Computes tactical details for ONE single move (runs asynchronously inside debounce, never on drop)
  function enrichSingleMoveDetail(baseMove) {
    if (!baseMove || !baseMove.fenBefore || !baseMove.fenAfter || typeof window.Chess !== 'function') {
      return baseMove;
    }
    try {
      const beforeChess = new window.Chess(baseMove.fenBefore);
      const legalCount = beforeChess.moves().length;
      const afterChess = new window.Chess(baseMove.fenAfter);
      const oppCaptures = afterChess.moves({ verbose: true }).filter((m) => m.captured);
      return {
        ...baseMove,
        legalCount,
        oppCaptures,
        isCheckmate: afterChess.isCheckmate(),
        isDraw: afterChess.isDraw()
      };
    } catch (_) {
      return {
        ...baseMove,
        legalCount: 20,
        oppCaptures: [],
        isCheckmate: false,
        isDraw: false
      };
    }
  }

  function evalToWhiteWinPct(ev) {
    if (!ev) return 50;
    if (ev.type === 'mate') {
      if (ev.value > 0) return 100;
      if (ev.value < 0) return 0;
      if (ev.winner === 'w') return 100;
      if (ev.winner === 'b') return 0;
      return 50;
    }
    const clamped = Math.max(-2500, Math.min(2500, ev.value || 0));
    const pct = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
    return Math.max(0, Math.min(100, pct));
  }

  function formatEvalText(ev) {
    if (!ev) return '0.0';
    if (ev.type === 'mate') {
      if (ev.value === 0) return '#';
      return (ev.value > 0 ? '+M' : '-M') + Math.abs(ev.value);
    }
    const val = (ev.value || 0) / 100;
    if (Math.abs(val) < 0.05) return '0.0';
    return (val > 0 ? '+' : '') + val.toFixed(1);
  }

  function moveAccuracyFromDrop(winDrop) {
    if (winDrop <= 0.15) return 100;
    const raw = 103.1668 * Math.exp(-0.04354 * winDrop) - 3.1669;
    return Math.max(0, Math.min(100, raw));
  }

  function uciToSan(fen, uci) {
    if (!fen || !uci || uci.length < 4 || typeof window.Chess !== 'function') return uci || '';
    try {
      const c = new window.Chess(fen);
      const res = c.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length >= 5 ? uci[4] : undefined
      });
      return res ? res.san : uci;
    } catch (_) {
      return uci;
    }
  }

  function formatMoveLabel(ply, san) {
    const moveNum = Math.ceil(ply / 2);
    const isWhite = ply % 2 === 1;
    return isWhite ? `${moveNum}. ${san}` : `${moveNum}... ${san}`;
  }

  function cacheSetBounded(map, key, value, maxSize) {
    if (map.size >= maxSize) {
      const oldestKey = map.keys().next().value;
      if (oldestKey !== undefined) map.delete(oldestKey);
    }
    map.set(key, value);
  }

  // ---- Stockfish Worker Factory & Evaluation ----

  function createStockfishWorker() {
    return new Promise((resolve, reject) => {
      let worker;
      try {
        worker = new Worker('engine/stockfish-19-lite-single.js');
      } catch (err) {
        reject(new Error('Could not start Stockfish worker.'));
        return;
      }

      let stage = 'uci';
      const timeout = setTimeout(() => {
        try { worker.terminate(); } catch (_) {}
        reject(new Error('Stockfish timed out while initializing.'));
      }, 15000);

      worker.onerror = (err) => {
        clearTimeout(timeout);
        try { worker.terminate(); } catch (_) {}
        reject(new Error(err.message || 'Stockfish worker error.'));
      };

      worker.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data || '');
        if (stage === 'uci' && line.includes('uciok')) {
          stage = 'ready';
          worker.postMessage('setoption name Threads value 1');
          worker.postMessage('setoption name Hash value 16');
          worker.postMessage('setoption name MultiPV value 2');
          worker.postMessage('ucinewgame');
          worker.postMessage('isready');
        } else if (stage === 'ready' && line.includes('readyok')) {
          clearTimeout(timeout);
          worker.onmessage = null;
          resolve(worker);
        }
      };

      worker.postMessage('uci');
    });
  }

  function waitReady(worker) {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          worker.onmessage = null;
          resolve();
        }
      }, 4000);

      worker.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data || '');
        if (line.includes('readyok') && !done) {
          done = true;
          clearTimeout(timer);
          worker.onmessage = null;
          resolve();
        }
      };
      worker.postMessage('isready');
    });
  }

  function evaluatePosition(worker, fen, depth, onRegisterAbort) {
    return new Promise((resolve) => {
      const turn = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
      const flipSign = turn === 'b' ? -1 : 1;

      const pvs = {};
      let settled = false;
      let aborted = false;

      const safetyTimer = setTimeout(() => {
        if (!settled) {
          try { worker.postMessage('stop'); } catch (_) {}
        }
      }, 12000);

      if (typeof onRegisterAbort === 'function') {
        onRegisterAbort(() => {
          aborted = true;
          if (!settled) {
            try { worker.postMessage('stop'); } catch (_) {}
          }
        });
      }

      function finish(bestmoveUci) {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        worker.onmessage = null;

        if (aborted) {
          resolve(null);
          return;
        }

        const pv1 = pvs[1] || {
          eval: { type: 'cp', value: 0 },
          uci: bestmoveUci || '',
          depth: 0
        };
        const pv2 = pvs[2] || null;

        if (!pv1.uci && bestmoveUci && bestmoveUci !== '(none)') {
          pv1.uci = bestmoveUci;
        }

        resolve({
          eval: pv1.eval,
          bestUci: pv1.uci,
          secondEval: pv2 ? pv2.eval : null,
          secondUci: pv2 ? pv2.uci : '',
          depth
        });
      }

      worker.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data || '');

        if (line.startsWith('info ') && line.includes(' score ')) {
          const depthMatch = line.match(/\bdepth\s+(\d+)/);
          const pvIdxMatch = line.match(/\bmultipv\s+(\d+)/);
          const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
          const pvMatch = line.match(/\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/);

          if (scoreMatch) {
            const d = depthMatch ? parseInt(depthMatch[1], 10) : 0;
            const pvNum = pvIdxMatch ? parseInt(pvIdxMatch[1], 10) : 1;
            const isBound = line.includes('upperbound') || line.includes('lowerbound');
            const existing = pvs[pvNum];

            if (!existing || d > existing.depth || (d === existing.depth && !isBound)) {
              const type = scoreMatch[1];
              const rawVal = parseInt(scoreMatch[2], 10);
              pvs[pvNum] = {
                depth: d,
                uci: pvMatch ? pvMatch[1] : (existing ? existing.uci : ''),
                eval: { type, value: rawVal * flipSign }
              };
            }
          }
        } else if (line.startsWith('bestmove')) {
          const parts = line.split(/\s+/);
          finish(parts[1] || '');
        }
      };

      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go depth ${depth}`);
    });
  }

  function terminateReviewWorker() {
    if (reviewWorker) {
      try { reviewWorker.terminate(); } catch (_) {}
      reviewWorker = null;
    }
  }

  function terminateLiveWorker() {
    liveRequestId++;
    clearTimeout(liveDebounceTimer);
    if (activeLiveEvalAbort) {
      try { activeLiveEvalAbort(); } catch (_) {}
      activeLiveEvalAbort = null;
    }
    if (liveWorker) {
      try { liveWorker.terminate(); } catch (_) {}
      liveWorker = null;
    }
    liveWorkerInitPromise = null;
  }

  async function ensureLiveWorker() {
    if (liveWorker) return liveWorker;
    if (!liveWorkerInitPromise) {
      liveWorkerInitPromise = createStockfishWorker()
        .then((w) => {
          liveWorker = w;
          return w;
        })
        .catch((err) => {
          liveWorkerInitPromise = null;
          throw err;
        });
    }
    return liveWorkerInitPromise;
  }

  function evalFenOnLiveWorker(fen, depth, reqId) {
    const key = fenKey(fen);
    const cached = liveEvalCache.get(key);
    if (cached && cached.depth >= depth) {
      return Promise.resolve(cached);
    }

    const task = liveQueue.then(async () => {
      if (reqId !== liveRequestId || isScanning || !liveEnabled) return null;

      const worker = await ensureLiveWorker();
      if (reqId !== liveRequestId || isScanning || !liveEnabled) return null;

      await waitReady(worker);
      if (reqId !== liveRequestId || isScanning || !liveEnabled) return null;

      const res = await evaluatePosition(worker, fen, depth, (abortFn) => {
        activeLiveEvalAbort = abortFn;
      });
      activeLiveEvalAbort = null;

      if (res) {
        cacheSetBounded(liveEvalCache, key, res, 400);
      }
      return res;
    });

    liveQueue = task.catch(() => {});
    return task;
  }

  // ---- Full Game Reconstruction (used only when running Full Game Review) ----

  function buildTimelineFromSans(sans) {
    if (typeof window.Chess !== 'function' || !sans.length) {
      return null;
    }

    const chess = new window.Chess();
    const fens = [chess.fen()];
    const moveDetails = [];

    for (let i = 0; i < sans.length; i++) {
      const fenBefore = chess.fen();
      const legalCount = chess.moves().length;
      let moveObj;
      try {
        moveObj = chess.move(sans[i]);
      } catch (_) {
        moveObj = null;
      }
      if (!moveObj) {
        return null;
      }

      const fenAfter = chess.fen();
      const oppCaptures = chess.moves({ verbose: true }).filter((m) => m.captured);
      const isCheckmate = chess.isCheckmate();
      const isDraw = chess.isDraw();

      fens.push(fenAfter);
      moveDetails.push({
        ply: i + 1,
        san: moveObj.san,
        from: moveObj.from,
        to: moveObj.to,
        color: moveObj.color,
        piece: moveObj.piece,
        captured: moveObj.captured || null,
        promotion: moveObj.promotion || null,
        uci: `${moveObj.from}${moveObj.to}${moveObj.promotion || ''}`,
        fenBefore,
        fenAfter,
        legalCount,
        oppCaptures,
        isCheckmate,
        isDraw
      });
    }

    return { sans, fens, moveDetails };
  }

  function buildGameTimeline() {
    if (typeof window.Chess !== 'function' || !window.KiyoBoard) {
      return { ok: false, error: 'Board is still initializing.' };
    }

    let sans = extractSans(window.KiyoBoard.getHistory());

    if (!sans.length && window.KiyoImport && typeof window.KiyoImport.getGameMeta === 'function') {
      const meta = window.KiyoImport.getGameMeta();
      if (meta && meta.pgn) {
        try {
          const tmp = new window.Chess();
          tmp.loadPgn(meta.pgn);
          sans = tmp.history();
        } catch (_) {}
      }
    }

    if (!sans.length) {
      return { ok: false, error: 'Play some moves or import a game first.' };
    }

    const built = buildTimelineFromSans(sans);
    if (!built) {
      return {
        ok: false,
        error: 'Game Review requires a full game starting from the standard initial position.'
      };
    }

    return { ok: true, ...built };
  }

  // ---- Move Classification Logic ----

  function isTacticalSacrifice(moveDetail) {
    if (!moveDetail || moveDetail.piece === 'p' || moveDetail.piece === 'k') return false;
    const movedVal = PIECE_VALUE[moveDetail.piece] || 0;
    const capturedVal = moveDetail.captured ? (PIECE_VALUE[moveDetail.captured] || 0) : 0;
    if (movedVal - capturedVal < 2) return false;
    return Array.isArray(moveDetail.oppCaptures) && moveDetail.oppCaptures.some((cap) => cap.to === moveDetail.to);
  }

  function classifyMove(moveDetail, beforeInfo, afterEval, isBook) {
    const color = moveDetail.color;
    const whiteWinBefore = evalToWhiteWinPct(beforeInfo.eval);
    const whiteWinAfter = evalToWhiteWinPct(afterEval);

    const moverWinBefore = color === 'w' ? whiteWinBefore : 100 - whiteWinBefore;
    const moverWinAfter = color === 'w' ? whiteWinAfter : 100 - whiteWinAfter;
    const winDrop = Math.max(0, moverWinBefore - moverWinAfter);

    const playedBest = Boolean(beforeInfo.bestUci && moveDetail.uci === beforeInfo.bestUci);
    const bestSan = beforeInfo.bestUci ? uciToSan(moveDetail.fenBefore, beforeInfo.bestUci) : '';

    let secondBestGap = 0;
    if (beforeInfo.secondEval) {
      const whiteWinSecond = evalToWhiteWinPct(beforeInfo.secondEval);
      const moverWinSecond = color === 'w' ? whiteWinSecond : 100 - whiteWinSecond;
      secondBestGap = Math.max(0, moverWinBefore - moverWinSecond);
    }

    let classification = 'good';
    let reason = '';

    const missedForcedMate =
      beforeInfo.eval.type === 'mate' &&
      ((color === 'w' && beforeInfo.eval.value > 0) || (color === 'b' && beforeInfo.eval.value < 0)) &&
      !(afterEval.type === 'mate' && ((color === 'w' && (afterEval.value > 0 || afterEval.winner === 'w')) || (color === 'b' && (afterEval.value < 0 || afterEval.winner === 'b'))));

    const allowedForcedMate =
      afterEval.type === 'mate' &&
      ((color === 'w' && afterEval.value < 0) || (color === 'b' && afterEval.value > 0)) &&
      !(beforeInfo.eval.type === 'mate' && ((color === 'w' && beforeInfo.eval.value < 0) || (color === 'b' && beforeInfo.eval.value > 0)));

    if (isBook) {
      classification = 'book';
      reason = 'Opening book theory';
    } else if (
      (playedBest || winDrop <= 1.8) &&
      isTacticalSacrifice(moveDetail) &&
      moverWinAfter >= 45 &&
      moverWinBefore < 92 &&
      moveDetail.legalCount >= 2 &&
      secondBestGap >= 5
    ) {
      classification = 'brilliant';
      reason = 'Sound tactical sacrifice';
    } else if (
      (playedBest || winDrop <= 1.2) &&
      moveDetail.legalCount >= 2 &&
      secondBestGap >= 12 &&
      moverWinAfter >= 35 &&
      moverWinBefore <= 94
    ) {
      classification = 'great';
      reason = 'Found the only strong move';
    } else if (playedBest || winDrop <= 0.8 || moveDetail.isCheckmate) {
      classification = 'best';
      reason = moveDetail.isCheckmate ? 'Delivered checkmate' : 'Top engine choice';
    } else if (allowedForcedMate && moverWinBefore >= 25) {
      classification = 'blunder';
      reason = 'Allows forced checkmate';
    } else if (missedForcedMate && moverWinAfter < 72) {
      classification = 'blunder';
      reason = 'Missed forced checkmate';
    } else if (winDrop <= 2.5) {
      classification = 'excellent';
      reason = 'Nearly as strong as the top choice';
    } else if (winDrop <= 6.0) {
      classification = 'good';
      reason = 'Solid move';
    } else if (winDrop <= 12.0) {
      classification = 'inaccuracy';
      reason = bestSan ? `Better was ${bestSan}` : 'Small slip in accuracy';
    } else if (winDrop <= 22.0) {
      classification = 'mistake';
      reason = bestSan ? `Better was ${bestSan}` : 'Gave up meaningful advantage';
    } else {
      classification = 'blunder';
      reason = bestSan ? `Best was ${bestSan}` : 'Decisive tactical error';
    }

    const accuracy =
      classification === 'book' || classification === 'best' || classification === 'brilliant' || classification === 'great'
        ? 100
        : moveAccuracyFromDrop(winDrop);

    return {
      ply: moveDetail.ply,
      san: moveDetail.san,
      from: moveDetail.from,
      to: moveDetail.to,
      uci: moveDetail.uci,
      fenBeforeKey: fenKey(moveDetail.fenBefore),
      color,
      classification,
      reason,
      bestUci: beforeInfo.bestUci,
      bestSan,
      playedBest,
      evalBefore: beforeInfo.eval,
      evalAfter: afterEval,
      whiteWinAfter,
      winDrop,
      accuracy
    };
  }

  function makeInstantBookMove(moveDetail) {
    return {
      ply: moveDetail.ply,
      san: moveDetail.san,
      from: moveDetail.from,
      to: moveDetail.to,
      uci: moveDetail.uci,
      fenBeforeKey: fenKey(moveDetail.fenBefore),
      color: moveDetail.color,
      classification: 'book',
      reason: 'Opening book theory',
      bestUci: '',
      bestSan: '',
      playedBest: true,
      evalBefore: { type: 'cp', value: 0 },
      evalAfter: null,
      whiteWinAfter: 50,
      winDrop: 0,
      accuracy: 100
    };
  }

  function computePlayerAccuracy(classifiedMoves, color) {
    const mine = classifiedMoves.filter((m) => m.color === color);
    if (!mine.length) return 100;
    const sum = mine.reduce((acc, m) => acc + m.accuracy, 0);
    return Math.round((sum / mine.length) * 10) / 10;
  }

  function buildCounts(classifiedMoves) {
    const counts = {
      w: { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      b: { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, inaccuracy: 0, mistake: 0, blunder: 0 }
    };
    for (const m of classifiedMoves) {
      if (counts[m.color] && counts[m.color][m.classification] != null) {
        counts[m.color][m.classification]++;
      }
    }
    return counts;
  }

  // ---- Cached Opening Book Lookup ----

  function getBookPliesSafe(sans) {
    if (
      !sans.length ||
      !isStandardGame() ||
      !window.KiyoOpenings ||
      typeof window.KiyoOpenings.isReady !== 'function' ||
      !window.KiyoOpenings.isReady() ||
      typeof window.KiyoOpenings.getBookPlies !== 'function'
    ) {
      return new Set();
    }

    const fenReady = typeof window.KiyoOpenings.isFenIndexReady === 'function'
      ? window.KiyoOpenings.isFenIndexReady()
      : false;
    // Book moves only ever occur in the first 28 plies
    const capSans = sans.length > 28 ? sans.slice(0, 28) : sans;
    const key = `${fenReady ? '1' : '0'}|${capSans.join(' ')}`;

    if (key === cachedBookKey) {
      return cachedBookPlies;
    }

    cachedBookPlies = window.KiyoOpenings.getBookPlies(capSans).bookPlies;
    cachedBookKey = key;
    return cachedBookPlies;
  }

  function getCustomMoveDetail(ply, curFen, sans) {
    if (ply < 1 || !sans.length) return null;

    const saved = customMoveByPly.get(ply);
    if (saved && fenKey(saved.fenAfter) === fenKey(curFen)) {
      return saved;
    }

    if (
      lastBoardState.fen &&
      ply === lastBoardState.ply + 1 &&
      typeof window.Chess === 'function'
    ) {
      try {
        const c = new window.Chess(lastBoardState.fen);
        const san = sans[ply - 1];
        const moveObj = san ? c.move(san) : null;
        if (moveObj && fenKey(c.fen()) === fenKey(curFen)) {
          const detail = {
            ply,
            san: moveObj.san,
            from: moveObj.from,
            to: moveObj.to,
            color: moveObj.color,
            piece: moveObj.piece,
            captured: moveObj.captured || null,
            promotion: moveObj.promotion || null,
            uci: `${moveObj.from}${moveObj.to}${moveObj.promotion || ''}`,
            fenBefore: lastBoardState.fen,
            fenAfter: curFen
          };
          customMoveByPly.set(ply, detail);
          return detail;
        }
      } catch (_) {}
    }

    return null;
  }

  // ---- Zero-Lag Live Move Grading ----

  function triggerLiveGrading(ply, curFen, history, sans) {
    liveRequestId++;
    const myReqId = liveRequestId;
    clearTimeout(liveDebounceTimer);
    if (activeLiveEvalAbort) {
      try { activeLiveEvalAbort(); } catch (_) {}
      activeLiveEvalAbort = null;
    }

    if (!liveEnabled || isScanning) {
      hideLiveBar();
      return;
    }

    if (!ply || ply < 1) {
      clearBoardBadge();
      hideLiveBar();
      if (curFen) {
        liveDebounceTimer = setTimeout(() => {
          if (myReqId !== liveRequestId || isScanning || !liveEnabled) return;
          evalFenOnLiveWorker(curFen, LIVE_DEPTH, myReqId).catch(() => {});
        }, 250);
      }
      return;
    }

    // O(1) lookup from verbose history (never replays the whole game!)
    const baseMove = getFastMoveAt(history, ply - 1) || getCustomMoveDetail(ply, curFen, sans);
    if (!baseMove) {
      clearBoardBadge();
      hideLiveBar();
      return;
    }

    const moveCacheKey = `${fenKey(baseMove.fenBefore)}|${baseMove.uci}`;

    // 1. Instant Cache check (0 ms)
    const cachedMove = liveMoveCache.get(moveCacheKey);
    if (cachedMove) {
      renderBoardBadgeFromMove(cachedMove);
      renderLiveBar(cachedMove, false);
      scheduleStampMoveList();
      return;
    }

    // 2. Instant Book check (cached O(1))
    const bookPlies = getBookPliesSafe(sans);
    if (bookPlies.has(ply)) {
      const bookMove = makeInstantBookMove(baseMove);
      cacheSetBounded(liveMoveCache, moveCacheKey, bookMove, 300);
      renderBoardBadgeFromMove(bookMove);
      renderLiveBar(bookMove, false);
      scheduleStampMoveList();

      liveDebounceTimer = setTimeout(() => {
        if (myReqId !== liveRequestId || isScanning || !liveEnabled) return;
        evalFenOnLiveWorker(baseMove.fenAfter, LIVE_DEPTH, myReqId).catch(() => {});
      }, 220);
      return;
    }

    // 3. Fast background Stockfish grading (debounced 100ms)
    clearBoardBadge();
    renderLiveBar({ ply: baseMove.ply, san: baseMove.san }, true);

    liveDebounceTimer = setTimeout(async () => {
      if (myReqId !== liveRequestId || isScanning || !liveEnabled) return;

      try {
        if (window.KiyoOpenings && window.KiyoOpenings.ready && !window.KiyoOpenings.isReady()) {
          try { await window.KiyoOpenings.ready; } catch (_) {}
          if (myReqId !== liveRequestId || isScanning || !liveEnabled) return;
          if (getBookPliesSafe(sans).has(ply)) {
            const bm = makeInstantBookMove(baseMove);
            cacheSetBounded(liveMoveCache, moveCacheKey, bm, 300);
            renderBoardBadgeFromMove(bm);
            renderLiveBar(bm, false);
            scheduleStampMoveList();
            return;
          }
        }

        const moveDetail = enrichSingleMoveDetail(baseMove);
        const beforeInfo = await evalFenOnLiveWorker(moveDetail.fenBefore, LIVE_DEPTH, myReqId);
        if (!beforeInfo || myReqId !== liveRequestId || isScanning || !liveEnabled) return;

        let afterEval;
        if (moveDetail.isCheckmate) {
          afterEval = { type: 'mate', value: 0, winner: moveDetail.color };
        } else if (moveDetail.isDraw) {
          afterEval = { type: 'cp', value: 0 };
        } else {
          const afterInfo = await evalFenOnLiveWorker(moveDetail.fenAfter, LIVE_DEPTH, myReqId);
          if (!afterInfo || myReqId !== liveRequestId || isScanning || !liveEnabled) return;
          afterEval = afterInfo.eval;
        }

        const graded = classifyMove(moveDetail, beforeInfo, afterEval, false);
        cacheSetBounded(liveMoveCache, moveCacheKey, graded, 300);

        if (myReqId !== liveRequestId || isScanning || !liveEnabled) return;

        renderBoardBadgeFromMove(graded);
        renderLiveBar(graded, false);
        scheduleStampMoveList();
      } catch (err) {
        if (myReqId === liveRequestId) {
          console.error('[KiyoReview] Live grading error:', err);
          hideLiveBar();
        }
      }
    }, 100);
  }

  // ---- Main Full Game Review Runner ----

  async function startReview(customDepth) {
    if (isScanning) return;

    const timeline = buildGameTimeline();
    if (!timeline.ok) {
      setReviewStatus(timeline.error, 'error');
      return;
    }

    const depthSelect = document.getElementById('review-depth-select');
    const targetDepth = customDepth || (depthSelect ? parseInt(depthSelect.value, 10) : 12) || 12;

    if (window.KiyoOpenings && window.KiyoOpenings.ready) {
      try { await window.KiyoOpenings.ready; } catch (_) {}
    }

    const bookInfo =
      window.KiyoOpenings && typeof window.KiyoOpenings.getBookPlies === 'function'
        ? window.KiyoOpenings.getBookPlies(timeline.sans)
        : { lastBookPly: 0, bookPlies: new Set(), opening: null };

    terminateLiveWorker();
    hideLiveBar();

    isScanning = true;
    cancelRequested = false;
    setScanningUI(true);
    setReviewStatus('');
    updateProgress(0, timeline.fens.length, 'Starting Stockfish 19…');

    const wasLivePaused =
      window.KiyoEngine && typeof window.KiyoEngine.isPaused === 'function'
        ? window.KiyoEngine.isPaused()
        : true;
    if (window.KiyoEngine && typeof window.KiyoEngine.pause === 'function' && !wasLivePaused) {
      window.KiyoEngine.pause();
    }

    try {
      terminateReviewWorker();
      reviewWorker = await createStockfishWorker();

      const evalResults = new Array(timeline.fens.length);
      const total = timeline.fens.length;

      for (let idx = 0; idx < total; idx++) {
        if (cancelRequested) {
          setReviewStatus('Review canceled.', 'info');
          return;
        }

        const moveText = idx === 0
          ? 'Evaluating starting position…'
          : `Analyzing ${formatMoveLabel(idx, timeline.sans[idx - 1])} (${idx}/${total - 1})…`;
        updateProgress(idx, total, moveText);

        if (idx > 0) {
          const md = timeline.moveDetails[idx - 1];
          if (md.isCheckmate) {
            evalResults[idx] = {
              eval: { type: 'mate', value: 0, winner: md.color },
              bestUci: '',
              secondEval: null,
              secondUci: '',
              depth: targetDepth
            };
            continue;
          }
          if (md.isDraw) {
            evalResults[idx] = {
              eval: { type: 'cp', value: 0 },
              bestUci: '',
              secondEval: null,
              secondUci: '',
              depth: targetDepth
            };
            continue;
          }
        }

        const res = await evaluatePosition(reviewWorker, timeline.fens[idx], targetDepth);
        evalResults[idx] = res;
        if (res) {
          cacheSetBounded(liveEvalCache, fenKey(timeline.fens[idx]), res, 400);
        }
      }

      if (cancelRequested) {
        setReviewStatus('Review canceled.', 'info');
        return;
      }

      updateProgress(total, total, 'Building report…');

      const classifiedMoves = [];
      for (let i = 0; i < timeline.moveDetails.length; i++) {
        const md = timeline.moveDetails[i];
        const beforeInfo = evalResults[i];
        const afterInfo = evalResults[i + 1];
        const isBook = bookInfo.bookPlies.has(md.ply);
        const graded = classifyMove(md, beforeInfo, afterInfo.eval, isBook);
        classifiedMoves.push(graded);
        cacheSetBounded(liveMoveCache, `${graded.fenBeforeKey}|${graded.uci}`, graded, 300);
      }

      const keyPlies = classifiedMoves
        .filter((m) => KEY_CLASSES.has(m.classification))
        .map((m) => m.ply);

      const meta =
        window.KiyoImport && typeof window.KiyoImport.getGameMeta === 'function'
          ? window.KiyoImport.getGameMeta()
          : null;

      activeReport = {
        sans: timeline.sans,
        fens: timeline.fens,
        fenKeys: timeline.fens.map(fenKey),
        evals: evalResults.map((r) => r.eval),
        winPcts: evalResults.map((r) => evalToWhiteWinPct(r.eval)),
        moves: classifiedMoves,
        keyPlies,
        whiteAccuracy: computePlayerAccuracy(classifiedMoves, 'w'),
        blackAccuracy: computePlayerAccuracy(classifiedMoves, 'b'),
        counts: buildCounts(classifiedMoves),
        opening: bookInfo.opening,
        meta,
        depth: targetDepth
      };

      renderFullReport(activeReport);
      syncCurrentPlyUI();
      stampMoveListBadges();

      completeListeners.forEach((cb) => {
        try { cb(activeReport); } catch (err) { console.error('[KiyoReview] Listener error:', err); }
      });
    } catch (err) {
      console.error('[KiyoReview] Review failed:', err);
      setReviewStatus(err.message || 'Game review hit an error. Please try again.', 'error');
    } finally {
      isScanning = false;
      cancelRequested = false;
      terminateReviewWorker();
      setScanningUI(false);

      if (window.KiyoEngine && typeof window.KiyoEngine.resume === 'function' && !wasLivePaused) {
        window.KiyoEngine.resume();
      }
    }
  }

  function cancelReview() {
    if (!isScanning) return;
    cancelRequested = true;
    terminateReviewWorker();
  }

  function clearReview() {
    if (isScanning) cancelReview();
    activeReport = null;
    customMoveByPly.clear();

    const resultsEl = document.getElementById('review-results');
    if (resultsEl) resultsEl.hidden = true;
    setReviewStatus('');
    hideLiveBar();
    clearBoardBadge();
    clearMoveListBadges();
  }

  function setLiveEnabled(enabled) {
    liveEnabled = Boolean(enabled);
    if (!document.body.classList.contains('kiyo-training-blind')) {
      localStorage.setItem(STORAGE_LIVE_KEY, String(liveEnabled));
    }
    updateLiveToggleUI();

    if (!liveEnabled) {
      terminateLiveWorker();
      hideLiveBar();
      if (!activeReport) {
        clearBoardBadge();
        clearMoveListBadges();
      }
    } else {
      syncCurrentPlyUI();
    }
  }

  // ---- Dynamic Live UI Injection ----

  function injectLiveUI() {
    const panel = document.getElementById('review-panel');
    if (!panel) return;

    const header = panel.querySelector('.rv-header');
    const heading = header ? header.querySelector('h2') : null;
    if (header && heading && !document.getElementById('btn-live-badges')) {
      const titleGroup = document.createElement('div');
      titleGroup.className = 'rv-title-group';
      header.insertBefore(titleGroup, heading);
      titleGroup.appendChild(heading);

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.id = 'btn-live-badges';
      toggleBtn.className = 'rv-live-toggle';
      toggleBtn.title = 'Automatically classify every move as you play';
      toggleBtn.innerHTML = '<span class="rv-live-dot" aria-hidden="true"></span><span class="rv-live-toggle-text">Live</span>';
      toggleBtn.addEventListener('click', () => setLiveEnabled(!liveEnabled));
      titleGroup.appendChild(toggleBtn);
    }

    if (!document.getElementById('rv-live-box')) {
      const liveBox = document.createElement('div');
      liveBox.id = 'rv-live-box';
      liveBox.className = 'rv-coach-box rv-live-box';
      liveBox.hidden = true;

      const resultsEl = document.getElementById('review-results');
      if (resultsEl && resultsEl.parentNode === panel) {
        panel.insertBefore(liveBox, resultsEl);
      } else {
        panel.appendChild(liveBox);
      }
    }

    updateLiveToggleUI();
  }

  function updateLiveToggleUI() {
    const btn = document.getElementById('btn-live-badges');
    if (!btn) return;
    btn.classList.toggle('is-on', liveEnabled);
    btn.setAttribute('aria-pressed', liveEnabled ? 'true' : 'false');
    const txt = btn.querySelector('.rv-live-toggle-text');
    if (txt) txt.textContent = liveEnabled ? 'Live ON' : 'Live OFF';
  }

  function hideLiveBar() {
    const box = document.getElementById('rv-live-box');
    if (box) {
      box.hidden = true;
      delete box.dataset.rvClass;
    }
  }

  function renderLiveBar(move, isGrading) {
    const box = document.getElementById('rv-live-box');
    if (!box) return;

    const resultsEl = document.getElementById('review-results');
    if (resultsEl && !resultsEl.hidden && activeReport && window.KiyoBoard) {
      const ply = window.KiyoBoard.getPly();
      if (activeReport.fenKeys[ply] === fenKey(window.KiyoBoard.getFen())) {
        box.hidden = true;
        return;
      }
    }

    box.hidden = false;

    if (isGrading) {
      delete box.dataset.rvClass;
      box.innerHTML = `
        <div class="rv-coach-row">
          <span class="rv-live-spinner" aria-hidden="true"></span>
          <div class="rv-coach-main">
            <span class="rv-coach-title">Grading ${escapeHtml(formatMoveLabel(move.ply, move.san))}…</span>
            <span class="rv-coach-sub">Evaluating move quality with Stockfish 19</span>
          </div>
        </div>
      `;
      return;
    }

    const meta = CLASS_META[move.classification];
    const iconHtml = getClassIconHtml(move.classification);
    const evalHtml = move.evalAfter
      ? `<span class="rv-coach-eval">${escapeHtml(formatEvalText(move.evalAfter))}</span>`
      : '';

    const showBeforeBtn =
      !move.playedBest && move.classification !== 'book' && move.bestSan
        ? `<button type="button" class="rv-see-best-btn" id="rv-live-jump-before-btn" title="Step back 1 ply to see Stockfish's best-move arrow">See ${escapeHtml(move.bestSan)}</button>`
        : '';

    box.dataset.rvClass = move.classification;
    box.innerHTML = `
      <div class="rv-coach-row">
        <span class="rv-coach-icon rv-cls-${move.classification}">${iconHtml}</span>
        <div class="rv-coach-main">
          <div class="rv-coach-top">
            <span class="rv-coach-title">${escapeHtml(formatMoveLabel(move.ply, move.san))} — <span class="rv-txt-${move.classification}">${escapeHtml(meta.label)}</span></span>
            ${evalHtml}
          </div>
          <div class="rv-coach-bottom">
            <span class="rv-coach-sub">${escapeHtml(move.reason)}</span>
            ${showBeforeBtn}
          </div>
        </div>
      </div>
    `;

    const jumpBtn = document.getElementById('rv-live-jump-before-btn');
    if (jumpBtn && window.KiyoBoard) {
      jumpBtn.addEventListener('click', () => {
        window.KiyoBoard.goToPly(Math.max(0, move.ply - 1));
      });
    }
  }

  // ---- Full Review UI Rendering ----

  function setScanningUI(scanning) {
    const startBtn = document.getElementById('btn-start-review');
    const cancelBtn = document.getElementById('btn-cancel-review');
    const depthSelect = document.getElementById('review-depth-select');
    const progressWrap = document.getElementById('review-progress-wrap');

    if (startBtn) {
      startBtn.disabled = scanning;
      startBtn.hidden = scanning;
    }
    if (cancelBtn) cancelBtn.hidden = !scanning;
    if (depthSelect) depthSelect.disabled = scanning;
    if (progressWrap) progressWrap.hidden = !scanning;
  }

  function updateProgress(done, total, text) {
    const fill = document.getElementById('review-progress-fill');
    const label = document.getElementById('review-progress-text');
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
    if (fill) fill.style.width = `${pct}%`;
    if (label) label.textContent = text || `${pct}%`;
  }

  function setReviewStatus(msg, type = 'info') {
    const el = document.getElementById('review-status');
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

  function renderFullReport(report) {
    const resultsEl = document.getElementById('review-results');
    if (!resultsEl) return;
    resultsEl.hidden = false;
    hideLiveBar();

    const wName = (report.meta && report.meta.type === 'pgn' && report.meta.white) || 'White';
    const bName = (report.meta && report.meta.type === 'pgn' && report.meta.black) || 'Black';

    const wNameEl = document.getElementById('rv-white-name');
    const bNameEl = document.getElementById('rv-black-name');
    const wAccEl = document.getElementById('rv-white-acc');
    const bAccEl = document.getElementById('rv-black-acc');

    if (wNameEl) wNameEl.textContent = wName;
    if (bNameEl) bNameEl.textContent = bName;
    if (wAccEl) wAccEl.textContent = `${report.whiteAccuracy.toFixed(1)}%`;
    if (bAccEl) bAccEl.textContent = `${report.blackAccuracy.toFixed(1)}%`;

    renderEvalGraph(report);
    renderCountsGrid(report);
  }

  // ---- Interactive SVG Eval Graph ----

  function renderEvalGraph(report) {
    const svg = document.getElementById('review-graph-svg');
    if (!svg) return;

    const W = 360;
    const H = 92;
    const totalPts = report.winPcts.length;
    const maxIdx = Math.max(1, totalPts - 1);

    const xOf = (ply) => (ply / maxIdx) * W;
    const yOf = (winPct) => H - (winPct / 100) * H;

    const linePoints = report.winPcts.map((pct, i) => `${xOf(i).toFixed(1)},${yOf(pct).toFixed(1)}`);
    const whiteArea = `0,${H} ${linePoints.join(' ')} ${W},${H}`;

    const dotsHtml = report.moves
      .filter((m) => KEY_CLASSES.has(m.classification))
      .map((m) => {
        const cx = xOf(m.ply).toFixed(1);
        const cy = yOf(report.winPcts[m.ply]).toFixed(1);
        return `<circle class="rv-graph-dot rv-cls-${m.classification}" cx="${cx}" cy="${cy}" r="4.5"></circle>`;
      })
      .join('');

    svg.innerHTML = `
      <rect class="rv-graph-bg-black" x="0" y="0" width="${W}" height="${H}"></rect>
      <polygon class="rv-graph-area-white" points="${whiteArea}"></polygon>
      <line class="rv-graph-midline" x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}"></line>
      <polyline class="rv-graph-line" points="${linePoints.join(' ')}"></polyline>
      ${dotsHtml}
      <line id="rv-graph-cursor" class="rv-graph-cursor" x1="0" y1="0" x2="0" y2="${H}"></line>
    `;
  }

  function updateGraphCursor(ply) {
    const cursor = document.getElementById('rv-graph-cursor');
    if (!cursor || !activeReport) return;
    const maxIdx = Math.max(1, activeReport.winPcts.length - 1);
    const clamped = Math.max(0, Math.min(ply, maxIdx));
    const x = ((clamped / maxIdx) * 360).toFixed(1);
    cursor.setAttribute('x1', x);
    cursor.setAttribute('x2', x);
  }

  function plyFromGraphPointer(clientX) {
    const svg = document.getElementById('review-graph-svg');
    if (!svg || !activeReport) return 0;
    const rect = svg.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const maxIdx = Math.max(1, activeReport.winPcts.length - 1);
    return Math.round(ratio * maxIdx);
  }

  function showGraphTooltip(ply, clientX) {
    const tip = document.getElementById('review-graph-tooltip');
    const wrap = document.getElementById('review-graph-wrap');
    if (!tip || !wrap || !activeReport) return;

    const rect = wrap.getBoundingClientRect();
    const leftPct = Math.max(12, Math.min(88, ((clientX - rect.left) / rect.width) * 100));
    tip.style.left = `${leftPct}%`;

    if (ply === 0) {
      tip.textContent = `Start · ${formatEvalText(activeReport.evals[0])}`;
    } else {
      const m = activeReport.moves[ply - 1];
      if (!m) return;
      const cls = CLASS_META[m.classification];
      tip.textContent = `${formatMoveLabel(m.ply, m.san)} · ${cls.label} (${formatEvalText(m.evalAfter)})`;
    }
    tip.hidden = false;
  }

  // ---- Classification Counts Grid ----

  function renderCountsGrid(report) {
    const grid = document.getElementById('review-counts-grid');
    if (!grid) return;

    const rows = [
      'brilliant',
      'great',
      'best',
      'excellent',
      'good',
      'book',
      'inaccuracy',
      'mistake',
      'blunder'
    ];

    grid.innerHTML = rows
      .map((key) => {
        const meta = CLASS_META[key];
        const wCount = report.counts.w[key] || 0;
        const bCount = report.counts.b[key] || 0;
        const iconHtml = getClassIconHtml(key);
        const dimClass = wCount === 0 && bCount === 0 ? ' is-zero' : '';
        return `
          <div class="rv-count-row${dimClass}" data-rv-class="${key}">
            <span class="rv-count-num">${wCount}</span>
            <span class="rv-count-mid">
              <span class="rv-pill-icon rv-cls-${key}">${iconHtml}</span>
              <span class="rv-count-label rv-txt-${key}">${escapeHtml(meta.label)}</span>
            </span>
            <span class="rv-count-num">${bCount}</span>
          </div>
        `;
      })
      .join('');
  }

  // ---- Current Ply Coach Feedback + Key Moments ----

  function renderCoachForPly(ply) {
    const box = document.getElementById('review-coach-box');
    const counter = document.getElementById('rv-key-counter');
    if (!box || !activeReport) return;

    if (counter) {
      const totalKeys = activeReport.keyPlies.length;
      const idx = activeReport.keyPlies.indexOf(ply);
      counter.textContent =
        totalKeys === 0
          ? 'No major errors'
          : idx >= 0
          ? `Key ${idx + 1} / ${totalKeys}`
          : `${totalKeys} key moment${totalKeys === 1 ? '' : 's'}`;
    }

    if (ply === 0) {
      delete box.dataset.rvClass;
      box.innerHTML = `
        <div class="rv-coach-main">
          <span class="rv-coach-title">Game Review Ready (Depth ${activeReport.depth})</span>
          <span class="rv-coach-sub">Step through the moves or click the eval graph to inspect each decision.</span>
        </div>
      `;
      return;
    }

    const m = activeReport.moves[ply - 1];
    if (!m) return;

    const meta = CLASS_META[m.classification];
    const iconHtml = getClassIconHtml(m.classification);
    const evalStr = formatEvalText(m.evalAfter);

    const showBeforeBtn =
      !m.playedBest && m.classification !== 'book' && m.bestSan
        ? `<button type="button" class="rv-see-best-btn" id="rv-jump-before-btn" title="Step back 1 ply to see Stockfish's best-move arrow">See ${escapeHtml(m.bestSan)}</button>`
        : '';

    box.dataset.rvClass = m.classification;
    box.innerHTML = `
      <div class="rv-coach-row">
        <span class="rv-coach-icon rv-cls-${m.classification}">${iconHtml}</span>
        <div class="rv-coach-main">
          <div class="rv-coach-top">
            <span class="rv-coach-title">${escapeHtml(formatMoveLabel(m.ply, m.san))} — <span class="rv-txt-${m.classification}">${escapeHtml(meta.label)}</span></span>
            <span class="rv-coach-eval">${escapeHtml(evalStr)}</span>
          </div>
          <div class="rv-coach-bottom">
            <span class="rv-coach-sub">${escapeHtml(m.reason)}</span>
            ${showBeforeBtn}
          </div>
        </div>
      </div>
    `;

    const jumpBtn = document.getElementById('rv-jump-before-btn');
    if (jumpBtn && window.KiyoBoard) {
      jumpBtn.addEventListener('click', () => {
        window.KiyoBoard.goToPly(Math.max(0, ply - 1));
      });
    }
  }

  function goToNextKeyMoment() {
    if (!activeReport || !activeReport.keyPlies.length || !window.KiyoBoard) return;
    const cur = window.KiyoBoard.getPly();
    const next = activeReport.keyPlies.find((p) => p > cur) ?? activeReport.keyPlies[0];
    window.KiyoBoard.goToPly(next);
  }

  function goToPrevKeyMoment() {
    if (!activeReport || !activeReport.keyPlies.length || !window.KiyoBoard) return;
    const cur = window.KiyoBoard.getPly();
    const prevList = activeReport.keyPlies.filter((p) => p < cur);
    const prev = prevList.length
      ? prevList[prevList.length - 1]
      : activeReport.keyPlies[activeReport.keyPlies.length - 1];
    window.KiyoBoard.goToPly(prev);
  }

  // ---- Board Square Corner Badge ----

  let lastRenderedBadgeMove = null;

  function clearBoardBadge() {
    lastRenderedBadgeMove = null;
    const layer = document.getElementById('review-badge-layer');
    if (layer) layer.innerHTML = '';
  }

  function renderBoardBadgeFromMove(m) {
    const layer = document.getElementById('review-badge-layer');
    if (!layer) return;

    if (!m || !m.to || m.to.length < 2) {
      lastRenderedBadgeMove = null;
      layer.innerHTML = '';
      return;
    }

    lastRenderedBadgeMove = m;

    const file = m.to.charCodeAt(0) - 97;
    const rank = parseInt(m.to[1], 10) - 1;
    const flipped =
      window.KiyoBoard && typeof window.KiyoBoard.isFlipped === 'function'
        ? window.KiyoBoard.isFlipped()
        : false;

    const col = flipped ? 7 - file : file;
    const row = flipped ? rank : 7 - rank;

    const leftPct = (col + 1) * 12.5;
    const topPct = row * 12.5;

    const meta = CLASS_META[m.classification];
    const iconHtml = getClassIconHtml(m.classification);

    const edgeRight = col === 7 ? ' rv-edge-right' : '';
    const edgeTop = row === 0 ? ' rv-edge-top' : '';

    layer.innerHTML = `
      <div
        class="rv-board-badge rv-cls-${m.classification}${edgeRight}${edgeTop}"
        style="left:${leftPct}%; top:${topPct}%;"
        title="${escapeHtml(formatMoveLabel(m.ply, m.san))} — ${escapeHtml(meta.label)}"
      >${iconHtml}</div>
    `;
  }

  // ---- O(1) Move List Badge Stamping ----

  function clearMoveListBadges() {
    const moveList = document.getElementById('move-list');
    if (!moveList) return;
    isStampingMoves = true;
    try {
      moveList.querySelectorAll('.rv-chip-badge').forEach((el) => el.remove());
      moveList.querySelectorAll('.move-chip').forEach((chip) => {
        chip.classList.remove('rv-has-badge');
        delete chip.dataset.rvClass;
      });
    } finally {
      isStampingMoves = false;
    }
  }

  function resolveMoveGradeForIndex(idx, history, bookPlies) {
    const fastMove = getFastMoveAt(history, idx);

    if (activeReport && activeReport.moves[idx]) {
      const rm = activeReport.moves[idx];
      if (!fastMove || (fastMove.uci === rm.uci && fenKey(fastMove.fenBefore) === rm.fenBeforeKey)) {
        return rm;
      }
    }

    if (!liveEnabled) return null;

    if (fastMove) {
      const key = `${fenKey(fastMove.fenBefore)}|${fastMove.uci}`;
      const cached = liveMoveCache.get(key);
      if (cached) return cached;
      if (bookPlies && bookPlies.has(fastMove.ply)) {
        return makeInstantBookMove(fastMove);
      }
    } else {
      const cm = customMoveByPly.get(idx + 1);
      if (cm) {
        const key = `${fenKey(cm.fenBefore)}|${cm.uci}`;
        const cached = liveMoveCache.get(key);
        if (cached) return cached;
      }
    }

    return null;
  }

  function scheduleStampMoveList() {
    if (stampRaf) return;
    stampRaf = requestAnimationFrame(() => {
      stampRaf = 0;
      stampMoveListBadges();
    });
  }

  function stampMoveListBadges() {
    const moveList = document.getElementById('move-list');
    if (!moveList || !window.KiyoBoard) return;

    const chips = moveList.querySelectorAll('.move-chip');
    if (!chips.length) return;

    if (!activeReport && !liveEnabled) {
      clearMoveListBadges();
      return;
    }

    const history = window.KiyoBoard.getHistory();
    const sans = extractSans(history);
    const bookPlies = getBookPliesSafe(sans);

    isStampingMoves = true;
    try {
      chips.forEach((chip, idx) => {
        const move = resolveMoveGradeForIndex(idx, history, bookPlies);
        const existing = chip.querySelector('.rv-chip-badge');

        if (!move) {
          if (existing) existing.remove();
          chip.classList.remove('rv-has-badge');
          delete chip.dataset.rvClass;
          return;
        }

        if (chip.dataset.rvClass === move.classification && existing) {
          return;
        }

        if (existing) existing.remove();

        const meta = CLASS_META[move.classification];
        const badge = document.createElement('span');
        badge.className = `rv-chip-badge rv-cls-${move.classification}`;
        badge.title = `${meta.label}${move.reason ? ' — ' + move.reason : ''}`;
        badge.innerHTML = getClassIconHtml(move.classification);

        chip.classList.add('rv-has-badge');
        chip.dataset.rvClass = move.classification;
        chip.appendChild(badge);
      });
    } finally {
      isStampingMoves = false;
    }
  }

  // ---- Position Sync ----

  function syncCurrentPlyUI() {
    if (!window.KiyoBoard) return;

    const ply = window.KiyoBoard.getPly();
    const curFen = window.KiyoBoard.getFen();
    const curFenKey = fenKey(curFen);
    const history = window.KiyoBoard.getHistory();
    const sans = extractSans(history);

    if (sans.length === 0 && ply === 0) {
      if (activeReport) clearReview();
      customMoveByPly.clear();
      clearBoardBadge();
      hideLiveBar();
      lastBoardState = { fen: curFen, ply: 0, sansLen: 0 };
      triggerLiveGrading(0, curFen, history, sans);
      return;
    }

    if (activeReport && activeReport.fenKeys[ply] && activeReport.fenKeys[ply] === curFenKey) {
      hideLiveBar();
      updateGraphCursor(ply);
      renderCoachForPly(ply);
      renderBoardBadgeFromMove(ply > 0 ? activeReport.moves[ply - 1] : null);
      scheduleStampMoveList();
      lastBoardState = { fen: curFen, ply, sansLen: sans.length };
      return;
    }

    triggerLiveGrading(ply, curFen, history, sans);
    scheduleStampMoveList();
    lastBoardState = { fen: curFen, ply, sansLen: sans.length };
  }

  // ---- Bootstrapping & Event Listeners ----

  function initUI() {
    injectLiveUI();

    const startBtn = document.getElementById('btn-start-review');
    const cancelBtn = document.getElementById('btn-cancel-review');
    const prevKeyBtn = document.getElementById('rv-prev-key');
    const nextKeyBtn = document.getElementById('rv-next-key');

    if (startBtn) startBtn.addEventListener('click', () => startReview());
    if (cancelBtn) cancelBtn.addEventListener('click', cancelReview);
    if (prevKeyBtn) prevKeyBtn.addEventListener('click', goToPrevKeyMoment);
    if (nextKeyBtn) nextKeyBtn.addEventListener('click', goToNextKeyMoment);

    const graphWrap = document.getElementById('review-graph-wrap');
    if (graphWrap) {
      graphWrap.addEventListener('pointerdown', (e) => {
        if (!activeReport || !window.KiyoBoard) return;
        isDraggingGraph = true;
        graphWrap.setPointerCapture(e.pointerId);
        const ply = plyFromGraphPointer(e.clientX);
        window.KiyoBoard.goToPly(ply);
        showGraphTooltip(ply, e.clientX);
      });

      graphWrap.addEventListener('pointermove', (e) => {
        if (!activeReport) return;
        const ply = plyFromGraphPointer(e.clientX);
        showGraphTooltip(ply, e.clientX);
        if (isDraggingGraph && window.KiyoBoard) {
          window.KiyoBoard.goToPly(ply);
        }
      });

      const endDrag = () => {
        isDraggingGraph = false;
      };
      graphWrap.addEventListener('pointerup', endDrag);
      graphWrap.addEventListener('pointercancel', endDrag);
      graphWrap.addEventListener('pointerleave', () => {
        isDraggingGraph = false;
        const tip = document.getElementById('review-graph-tooltip');
        if (tip) tip.hidden = true;
      });
    }

    const refreshBadgeAfterFlip = () => {
      setTimeout(() => {
        if (lastRenderedBadgeMove) {
          renderBoardBadgeFromMove(lastRenderedBadgeMove);
        }
      }, 0);
    };

    const flipBtn = document.getElementById('btn-flip');
    if (flipBtn) flipBtn.addEventListener('click', refreshBadgeAfterFlip);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'f' || e.key === 'F') {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        refreshBadgeAfterFlip();
      }
    });

    if (window.KiyoImport && typeof window.KiyoImport.onGameLoad === 'function') {
      window.KiyoImport.onGameLoad(() => {
        clearReview();
        setTimeout(syncCurrentPlyUI, 20);
      });
    }

    const moveList = document.getElementById('move-list');
    if (moveList && typeof MutationObserver === 'function') {
      moveListObserver = new MutationObserver(() => {
        if (isStampingMoves) return;
        if (!activeReport && !liveEnabled) return;
        scheduleStampMoveList();
      });
      moveListObserver.observe(moveList, { childList: true, subtree: true });
    }
  }

  function bindBoardWhenReady(attempts = 0) {
    if (window.KiyoBoard && typeof window.KiyoBoard.onPositionChange === 'function') {
      window.KiyoBoard.onPositionChange(() => {
        syncCurrentPlyUI();
      });
      syncCurrentPlyUI();
      return;
    }
    if (attempts < 100) {
      setTimeout(() => bindBoardWhenReady(attempts + 1), 50);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initUI();
      bindBoardWhenReady();
    });
  } else {
    initUI();
    bindBoardWhenReady();
  }

  // ---- Public API ----

  window.KiyoReview = {
    startReview,
    cancelReview,
    clearReview,
    setLiveEnabled,
    isLiveEnabled: () => liveEnabled,
    getReport: () => activeReport,
    goToNextKeyMoment,
    goToPrevKeyMoment,
    onReviewComplete: (cb) => {
      if (typeof cb === 'function') completeListeners.add(cb);
      return () => completeListeners.delete(cb);
    }
  };
})();
