/* ============================================================================
   Kiyo's Chess World — js/review.js
   Phase 3: Full Game Review — Accuracy %, 9 Move Classifications,
            Interactive Eval Graph, Coach Feedback, Move & Board Badges
   Exposes: window.KiyoReview
   ============================================================================ */

(function () {
  'use strict';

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

  const BOOK_SVG =
    '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>' +
    '<path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>';

  const KEY_CLASSES = new Set(['brilliant', 'great', 'mistake', 'blunder']);

  let reviewWorker = null;
  let isScanning = false;
  let cancelRequested = false;
  let activeReport = null; // { sans, fens, evals, moves, keyPlies, whiteAccuracy, blackAccuracy, counts, meta, depth }
  let moveListObserver = null;
  let isStampingMoves = false;
  let isDraggingGraph = false;
  const completeListeners = new Set();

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

  // ---- Dedicated Stockfish Review Worker ----

  function createReviewWorker() {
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

  function terminateReviewWorker() {
    if (reviewWorker) {
      try { reviewWorker.terminate(); } catch (_) {}
      reviewWorker = null;
    }
  }

  function evaluatePosition(worker, fen, depth) {
    return new Promise((resolve) => {
      const turn = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
      const flipSign = turn === 'b' ? -1 : 1;

      const pvs = {};
      let settled = false;

      const safetyTimer = setTimeout(() => {
        if (!settled) {
          try { worker.postMessage('stop'); } catch (_) {}
        }
      }, 12000);

      function finish(bestmoveUci) {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        worker.onmessage = null;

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
          secondUci: pv2 ? pv2.uci : ''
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

  // ---- Game Reconstruction ----

  function buildGameTimeline() {
    if (typeof window.Chess !== 'function' || !window.KiyoBoard) {
      return { ok: false, error: 'Board is still initializing.' };
    }

    let sans = extractSans(window.KiyoBoard.getHistory());

    // Fallback to imported PGN if history is empty for any reason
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
        return {
          ok: false,
          error: 'Game Review requires a full game starting from the standard initial position.'
        };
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

    return { ok: true, sans, fens, moveDetails };
  }

  // ---- Move Classification Logic ----

  function isTacticalSacrifice(moveDetail) {
    if (!moveDetail || moveDetail.piece === 'p' || moveDetail.piece === 'k') return false;
    const movedVal = PIECE_VALUE[moveDetail.piece] || 0;
    const capturedVal = moveDetail.captured ? (PIECE_VALUE[moveDetail.captured] || 0) : 0;
    if (movedVal - capturedVal < 2) return false;

    // Opponent has a legal capture on the square we just landed on
    return moveDetail.oppCaptures.some((cap) => cap.to === moveDetail.to);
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

    // Compute gap between 1st best move and 2nd best move (for Great / Brilliant)
    let secondBestGap = 0;
    if (beforeInfo.secondEval) {
      const whiteWinSecond = evalToWhiteWinPct(beforeInfo.secondEval);
      const moverWinSecond = color === 'w' ? whiteWinSecond : 100 - whiteWinSecond;
      secondBestGap = Math.max(0, moverWinBefore - moverWinSecond);
    }

    let classification = 'good';
    let reason = '';

    // Check mate swings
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

  // ---- Main Review Runner ----

  async function startReview(customDepth) {
    if (isScanning) return;

    const timeline = buildGameTimeline();
    if (!timeline.ok) {
      setReviewStatus(timeline.error, 'error');
      return;
    }

    const depthSelect = document.getElementById('review-depth-select');
    const targetDepth = customDepth || (depthSelect ? parseInt(depthSelect.value, 10) : 12) || 12;

    // Make sure opening book finished loading if available
    if (window.KiyoOpenings && window.KiyoOpenings.ready) {
      try { await window.KiyoOpenings.ready; } catch (_) {}
    }

    const bookInfo =
      window.KiyoOpenings && typeof window.KiyoOpenings.getBookPlies === 'function'
        ? window.KiyoOpenings.getBookPlies(timeline.sans)
        : { lastBookPly: 0, bookPlies: new Set(), opening: null };

    isScanning = true;
    cancelRequested = false;
    setScanningUI(true);
    setReviewStatus('');
    updateProgress(0, timeline.fens.length, 'Starting Stockfish 19…');

    // Pause live analysis engine during scan so CPU focuses on the review
    const wasLivePaused =
      window.KiyoEngine && typeof window.KiyoEngine.isPaused === 'function'
        ? window.KiyoEngine.isPaused()
        : true;
    if (window.KiyoEngine && typeof window.KiyoEngine.pause === 'function' && !wasLivePaused) {
      window.KiyoEngine.pause();
    }

    try {
      terminateReviewWorker();
      reviewWorker = await createReviewWorker();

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

        // Skip Stockfish on terminal positions (checkmate / stalemate / draw)
        if (idx > 0) {
          const md = timeline.moveDetails[idx - 1];
          if (md.isCheckmate) {
            evalResults[idx] = {
              eval: { type: 'mate', value: 0, winner: md.color },
              bestUci: '',
              secondEval: null,
              secondUci: ''
            };
            continue;
          }
          if (md.isDraw) {
            evalResults[idx] = {
              eval: { type: 'cp', value: 0 },
              bestUci: '',
              secondEval: null,
              secondUci: ''
            };
            continue;
          }
        }

        evalResults[idx] = await evaluatePosition(reviewWorker, timeline.fens[idx], targetDepth);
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
        classifiedMoves.push(classifyMove(md, beforeInfo, afterInfo.eval, isBook));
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

    const resultsEl = document.getElementById('review-results');
    if (resultsEl) resultsEl.hidden = true;
    setReviewStatus('');
    clearBoardBadge();
    clearMoveListBadges();
  }

  // ---- UI Rendering ----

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

    // Markers for Brilliant, Great, Mistake, Blunder
    const dotsHtml = report.moves
      .filter((m) => KEY_CLASSES.has(m.classification))
      .map((m) => {
        const cx = xOf(m.ply).toFixed(1);
        const cy = yOf(report.winPcts[m.ply]).toFixed(1);
        return `<circle class="rv-graph-dot rv-cls-${m.classification}" cx="${cx}" cy="${cy}" r="3.4"></circle>`;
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
        const iconHtml = key === 'book' ? BOOK_SVG : escapeHtml(meta.symbol);
        const dimClass = wCount === 0 && bCount === 0 ? ' is-zero' : '';
        return `
          <div class="rv-count-row${dimClass}">
            <span class="rv-count-num">${wCount}</span>
            <span class="rv-count-mid">
              <span class="rv-pill-icon rv-cls-${key}">${iconHtml}</span>
              <span class="rv-count-label">${escapeHtml(meta.label)}</span>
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
    const iconHtml = m.classification === 'book' ? BOOK_SVG : escapeHtml(meta.symbol);
    const evalStr = formatEvalText(m.evalAfter);

    const showBeforeBtn =
      !m.playedBest && m.classification !== 'book' && m.bestSan
        ? `<button type="button" class="rv-see-best-btn" id="rv-jump-before-btn" title="Step back 1 ply to see Stockfish's best-move arrow">See ${escapeHtml(m.bestSan)}</button>`
        : '';

    box.innerHTML = `
      <div class="rv-coach-row">
        <span class="rv-coach-icon rv-cls-${m.classification}">${iconHtml}</span>
        <div class="rv-coach-main">
          <div class="rv-coach-top">
            <span class="rv-coach-title">${escapeHtml(formatMoveLabel(m.ply, m.san))} — ${escapeHtml(meta.label)}</span>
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

  function clearBoardBadge() {
    const layer = document.getElementById('review-badge-layer');
    if (layer) layer.innerHTML = '';
  }

  function renderBoardBadge(ply) {
    const layer = document.getElementById('review-badge-layer');
    if (!layer) return;

    if (!activeReport || !ply || ply < 1) {
      layer.innerHTML = '';
      return;
    }

    const m = activeReport.moves[ply - 1];
    if (!m || !m.to || m.to.length < 2) {
      layer.innerHTML = '';
      return;
    }

    const file = m.to.charCodeAt(0) - 97; // 0..7
    const rank = parseInt(m.to[1], 10) - 1; // 0..7
    const flipped =
      window.KiyoBoard && typeof window.KiyoBoard.isFlipped === 'function'
        ? window.KiyoBoard.isFlipped()
        : false;

    const col = flipped ? 7 - file : file;
    const row = flipped ? rank : 7 - rank;

    // Anchor at top-right corner of destination square, inset gently on edges
    const leftPct = (col + 1) * 12.5;
    const topPct = row * 12.5;

    const meta = CLASS_META[m.classification];
    const iconHtml = m.classification === 'book' ? BOOK_SVG : escapeHtml(meta.symbol);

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

  // ---- Move List Badge Stamping ----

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

  function stampMoveListBadges() {
    const moveList = document.getElementById('move-list');
    if (!moveList || !activeReport) return;

    const chips = moveList.querySelectorAll('.move-chip');
    if (!chips.length) return;

    isStampingMoves = true;
    try {
      chips.forEach((chip, idx) => {
        const move = activeReport.moves[idx];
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
        if (move.classification === 'book') {
          badge.innerHTML = BOOK_SVG;
        } else {
          badge.textContent = meta.short;
        }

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
    if (!activeReport || !window.KiyoBoard) return;

    const ply = window.KiyoBoard.getPly();
    const curFenKey = fenKey(window.KiyoBoard.getFen());
    const historyLen = extractSans(window.KiyoBoard.getHistory()).length;

    // If board was reset to empty, clear old review
    if (historyLen === 0 && ply === 0) {
      clearReview();
      return;
    }

    // Check whether current board position still matches the reviewed game at this ply
    if (activeReport.fenKeys[ply] && activeReport.fenKeys[ply] === curFenKey) {
      updateGraphCursor(ply);
      renderCoachForPly(ply);
      renderBoardBadge(ply);
      stampMoveListBadges();
    } else {
      // User branched off into a new variation line — hide board badge while keeping report intact
      clearBoardBadge();
    }
  }

  // ---- Bootstrapping & Event Listeners ----

  function initUI() {
    const startBtn = document.getElementById('btn-start-review');
    const cancelBtn = document.getElementById('btn-cancel-review');
    const prevKeyBtn = document.getElementById('rv-prev-key');
    const nextKeyBtn = document.getElementById('rv-next-key');

    if (startBtn) startBtn.addEventListener('click', () => startReview());
    if (cancelBtn) cancelBtn.addEventListener('click', cancelReview);
    if (prevKeyBtn) prevKeyBtn.addEventListener('click', goToPrevKeyMoment);
    if (nextKeyBtn) nextKeyBtn.addEventListener('click', goToNextKeyMoment);

    // Interactive graph pointer click & drag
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

    // Re-align board corner badge whenever board flips
    const flipBtn = document.getElementById('btn-flip');
    if (flipBtn) {
      flipBtn.addEventListener('click', () => {
        setTimeout(() => {
          if (activeReport && window.KiyoBoard) {
            renderBoardBadge(window.KiyoBoard.getPly());
          }
        }, 0);
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'f' || e.key === 'F') {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        setTimeout(() => {
          if (activeReport && window.KiyoBoard) {
            renderBoardBadge(window.KiyoBoard.getPly());
          }
        }, 0);
      }
    });

    // Clear stale review when a brand-new game is imported
    if (window.KiyoImport && typeof window.KiyoImport.onGameLoad === 'function') {
      window.KiyoImport.onGameLoad(() => {
        clearReview();
      });
    }

    // Keep move-list badges stamped whenever board.js re-renders #move-list
    const moveList = document.getElementById('move-list');
    if (moveList && typeof MutationObserver === 'function') {
      moveListObserver = new MutationObserver(() => {
        if (isStampingMoves || !activeReport) return;
        stampMoveListBadges();
      });
      moveListObserver.observe(moveList, { childList: true, subtree: true });
    }
  }

  function bindBoardWhenReady(attempts = 0) {
    if (window.KiyoBoard && typeof window.KiyoBoard.onPositionChange === 'function') {
      window.KiyoBoard.onPositionChange(() => {
        syncCurrentPlyUI();
      });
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
    getReport: () => activeReport,
    goToNextKeyMoment,
    goToPrevKeyMoment,
    onReviewComplete: (cb) => {
      if (typeof cb === 'function') completeListeners.add(cb);
      return () => completeListeners.delete(cb);
    }
  };
})();
