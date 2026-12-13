/* ============================================================================
   Kiyo's Chess World — js/trainer.js
   Phase 4: Practice & Play
     1. Play vs Stockfish (800–2600 Elo, New Game or From Current Position)
        + Chess.com-style Smart Backward / Forward & Takeback Navigation
     2. Retry Your Mistakes (Interactive Drill powered by KiyoReview)
   Exposes: window.KiyoTrainer
   ============================================================================ */

(function () {
  'use strict';

  const BOT_PROFILES = {
    '800':  { name: 'Beginner Bot',     elo: 800,  mode: 'skill', skill: 0,  depth: 2, multiPv: 4, movetime: 250 },
    '1100': { name: 'Casual Bot',       elo: 1100, mode: 'skill', skill: 2,  depth: 4, multiPv: 3, movetime: 300 },
    '1400': { name: 'Intermediate Bot', elo: 1400, mode: 'elo',   eloVal: 1400, movetime: 350 },
    '1700': { name: 'Club Bot',         elo: 1700, mode: 'elo',   eloVal: 1700, movetime: 420 },
    '2000': { name: 'Expert Bot',       elo: 2000, mode: 'elo',   eloVal: 2000, movetime: 520 },
    '2300': { name: 'Master Bot',       elo: 2300, mode: 'elo',   eloVal: 2300, movetime: 620 },
    '2600': { name: 'GM Stockfish',     elo: 2600, mode: 'max',   movetime: 750 }
  };

  let activeTab = 'bot';
  let mode = 'idle'; // 'idle' | 'bot' | 'drill'
  let trainerWorker = null;
  let activeQueryAbort = null;
  let botTurnToken = 0;
  let botReplyTimer = null;
  let resumeBotOnTip = false;
  let savedEnginePaused = false;
  let savedLiveBadges = true;

  // Bot match state
  let botState = null; // { profile, playerColor, botColor, thinking, ended }

  // Mistake Drill state
  let drillState = null; // { items, index, solvedCount, checking, solvedCurrent, backup }

  // ---- Helpers ----

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function playSound(kind) {
    if (window.KiyoSound && typeof window.KiyoSound.play === 'function') {
      window.KiyoSound.play(kind);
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

  function formatMoveLabel(ply, san) {
    const moveNum = Math.ceil(ply / 2);
    return ply % 2 === 1 ? `${moveNum}. ${san}` : `${moveNum}... ${san}`;
  }

  function enterBlindMode() {
    document.body.classList.add('kiyo-training-blind');
    if (window.KiyoEngine) {
      savedEnginePaused = typeof window.KiyoEngine.isPaused === 'function' ? window.KiyoEngine.isPaused() : false;
      if (!savedEnginePaused && typeof window.KiyoEngine.pause === 'function') {
        window.KiyoEngine.pause();
      }
    }
    if (window.KiyoReview) {
      savedLiveBadges = typeof window.KiyoReview.isLiveEnabled === 'function' ? window.KiyoReview.isLiveEnabled() : true;
      if (savedLiveBadges && typeof window.KiyoReview.setLiveEnabled === 'function') {
        window.KiyoReview.setLiveEnabled(false);
      }
    }
  }

  function exitBlindMode() {
    document.body.classList.remove('kiyo-training-blind');
    if (window.KiyoBoard) {
      window.KiyoBoard.setInteractive(true, null);
      window.KiyoBoard.setBeforeMoveHook(null);
      if (typeof window.KiyoBoard.setNavigationHook === 'function') {
        window.KiyoBoard.setNavigationHook(null);
      }
      window.KiyoBoard.setHintSquare(null);
      window.KiyoBoard.setArrows([]);
    }
    if (window.KiyoEngine && !savedEnginePaused && typeof window.KiyoEngine.resume === 'function') {
      window.KiyoEngine.resume();
    }
    if (window.KiyoReview && savedLiveBadges && typeof window.KiyoReview.setLiveEnabled === 'function') {
      window.KiyoReview.setLiveEnabled(true);
    }
  }

  // ---- Dedicated Trainer Stockfish Worker ----

  function cancelBotThinking() {
    botTurnToken++;
    if (botReplyTimer) {
      clearTimeout(botReplyTimer);
      botReplyTimer = null;
    }
    if (activeQueryAbort) {
      try { activeQueryAbort(); } catch (_) {}
      activeQueryAbort = null;
    }
    if (botState) {
      botState.thinking = false;
    }
  }

  function terminateTrainerWorker() {
    cancelBotThinking();
    if (trainerWorker) {
      try { trainerWorker.terminate(); } catch (_) {}
      trainerWorker = null;
    }
  }

  function spawnTrainerWorker(setupCommands = []) {
    terminateTrainerWorker();
    return new Promise((resolve, reject) => {
      let w;
      try {
        w = new Worker('engine/stockfish-19-lite-single.js');
      } catch (err) {
        reject(new Error('Could not launch Stockfish worker.'));
        return;
      }

      let stage = 'uci';
      const timer = setTimeout(() => {
        try { w.terminate(); } catch (_) {}
        reject(new Error('Stockfish timed out.'));
      }, 15000);

      w.onerror = (err) => {
        clearTimeout(timer);
        try { w.terminate(); } catch (_) {}
        reject(new Error(err.message || 'Stockfish worker failed.'));
      };

      w.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data || '');
        if (stage === 'uci' && line.includes('uciok')) {
          stage = 'ready';
          w.postMessage('setoption name Threads value 1');
          w.postMessage('setoption name Hash value 16');
          setupCommands.forEach((cmd) => w.postMessage(cmd));
          w.postMessage('ucinewgame');
          w.postMessage('isready');
        } else if (stage === 'ready' && line.includes('readyok')) {
          clearTimeout(timer);
          w.onmessage = null;
          trainerWorker = w;
          resolve(w);
        }
      };

      w.postMessage('uci');
    });
  }

  function waitWorkerReady(worker) {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          worker.onmessage = null;
          resolve();
        }
      }, 3000);

      worker.onmessage = (e) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data || '');
        if (line.includes('readyok') && !done) {
          done = true;
          clearTimeout(timer);
          worker.onmessage = null;
          resolve();
        }
      };
      try {
        worker.postMessage('isready');
      } catch (_) {
        done = true;
        clearTimeout(timer);
        resolve();
      }
    });
  }

  async function queryWorkerMove(worker, fen, goCmd, multiPvCount = 1) {
    // Abort any previous query cleanly and flush the worker before starting a new search
    if (activeQueryAbort) {
      try { activeQueryAbort(); } catch (_) {}
      activeQueryAbort = null;
    }

    await waitWorkerReady(worker);
    if (worker !== trainerWorker) {
      return { aborted: true, bestmove: '', lines: [] };
    }

    return new Promise((resolve) => {
      const turn = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
      const flipSign = turn === 'b' ? -1 : 1;
      const pvs = {};
      let settled = false;

      const safety = setTimeout(() => {
        if (!settled) {
          try { worker.postMessage('stop'); } catch (_) {}
        }
      }, 8000);

      function finish(bestmove, aborted = false) {
        if (settled) return;
        settled = true;
        clearTimeout(safety);
        if (activeQueryAbort === abortFn) activeQueryAbort = null;
        worker.onmessage = null;

        if (aborted) {
          resolve({ aborted: true, bestmove: '', lines: [] });
          return;
        }

        const lines = [];
        for (let k = 1; k <= multiPvCount; k++) {
          if (pvs[k]) lines.push(pvs[k]);
        }

        resolve({
          aborted: false,
          bestmove: bestmove && bestmove !== '(none)' ? bestmove : (lines[0] ? lines[0].uci : ''),
          lines
        });
      }

      const abortFn = () => {
        try { worker.postMessage('stop'); } catch (_) {}
        finish('', true);
      };
      activeQueryAbort = abortFn;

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
            const existing = pvs[pvNum];
            if (!existing || d >= existing.depth) {
              pvs[pvNum] = {
                depth: d,
                uci: pvMatch ? pvMatch[1] : (existing ? existing.uci : ''),
                eval: { type: scoreMatch[1], value: parseInt(scoreMatch[2], 10) * flipSign }
              };
            }
          }
        } else if (line.startsWith('bestmove')) {
          const parts = line.split(/\s+/);
          finish(parts[1] || '', false);
        }
      };

      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(goCmd);
    });
  }

  function pickBotUci(profile, result) {
    if (profile.mode !== 'skill' || !result.lines.length) {
      return result.bestmove;
    }

    const candidates = result.lines.map((l) => l.uci).filter(Boolean);
    if (!candidates.length) return result.bestmove;

    // 800 Elo mixes in natural beginner slips; 1100 plays mostly top 1–2 moves
    const roll = Math.random();
    if (profile.elo <= 800) {
      if (roll < 0.35 && candidates[0]) return candidates[0];
      if (roll < 0.65 && candidates[1]) return candidates[1];
      if (roll < 0.88 && candidates[2]) return candidates[2];
      return candidates[candidates.length - 1];
    }
    if (roll < 0.55 && candidates[0]) return candidates[0];
    if (roll < 0.85 && candidates[1]) return candidates[1];
    return candidates[candidates.length - 1];
  }

  // ============================================================================
  // MODE 1: PLAY VS STOCKFISH
  // ============================================================================

  function handleBotNavigation(action) {
    if (mode !== 'bot' || !botState || botState.ended || !window.KiyoBoard) {
      return false;
    }

    const curPly = window.KiyoBoard.getPly();
    const total = window.KiyoBoard.getHistory().length;
    const turn = new window.Chess(window.KiyoBoard.getFen()).turn();

    // Stop any running bot search/timer before navigating
    cancelBotThinking();

    if (action === 'prev') {
      if (curPly === 0) return true;
      // If it's the bot's turn, player moved & bot hasn't moved yet -> undo 1 ply (player's move only).
      // If it's the player's turn, bot already replied -> step back 2 plies (both bot's and player's moves).
      const step = turn === botState.botColor ? 1 : 2;
      const targetPly = Math.max(0, curPly - step);
      resumeBotOnTip = false;
      window.KiyoBoard.goToPly(targetPly);
      return true;
    }

    if (action === 'next') {
      if (curPly >= total) return true;
      // Mirror prev: step 1 ply off a bot-turn ply, or 2 plies from player's turn to replay both sides.
      const step = turn === botState.botColor ? 1 : 2;
      const targetPly = Math.min(total, curPly + step);
      resumeBotOnTip = targetPly === total;
      window.KiyoBoard.goToPly(targetPly);
      return true;
    }

    if (action === 'first') {
      if (curPly === 0) return true;
      resumeBotOnTip = false;
      window.KiyoBoard.goToPly(0);
      return true;
    }

    if (action === 'last') {
      if (curPly >= total) {
        if (turn === botState.botColor) triggerBotTurn();
        return true;
      }
      resumeBotOnTip = true;
      window.KiyoBoard.goToPly(total);
      return true;
    }

    return false;
  }

  async function startBotGame() {
    if (!window.KiyoBoard || typeof window.Chess !== 'function') return;
    if (mode !== 'idle') stopCurrentMode(true);

    const eloSelect = document.getElementById('bot-elo-select');
    const colorSelect = document.getElementById('bot-color-select');
    const startSelect = document.getElementById('bot-start-select');

    const profileKey = eloSelect ? eloSelect.value : '1400';
    const profile = BOT_PROFILES[profileKey] || BOT_PROFILES['1400'];

    let playerColor = colorSelect ? colorSelect.value : 'w';
    if (playerColor === 'random') {
      playerColor = Math.random() < 0.5 ? 'w' : 'b';
    }
    const botColor = playerColor === 'w' ? 'b' : 'w';
    const startFromCurrent = startSelect && startSelect.value === 'current';

    mode = 'bot';
    botState = {
      profile,
      playerColor,
      botColor,
      thinking: false,
      ended: false
    };

    enterBlindMode();
    if (typeof window.KiyoBoard.setNavigationHook === 'function') {
      window.KiyoBoard.setNavigationHook(handleBotNavigation);
    }
    if (window.KiyoReview && typeof window.KiyoReview.clearReview === 'function') {
      window.KiyoReview.clearReview();
    }

    if (!startFromCurrent) {
      window.KiyoBoard.resetBoard();
    }

    window.KiyoBoard.setFlipped(playerColor === 'b');
    window.KiyoBoard.setInteractive(false, playerColor);
    updateBotUI(`Starting ${profile.name} (${profile.elo})…`);

    const setupCmds = [];
    if (profile.mode === 'elo') {
      setupCmds.push('setoption name UCI_LimitStrength value true');
      setupCmds.push(`setoption name UCI_Elo value ${profile.eloVal}`);
    } else if (profile.mode === 'skill') {
      setupCmds.push('setoption name UCI_LimitStrength value false');
      setupCmds.push(`setoption name Skill Level value ${profile.skill}`);
      setupCmds.push(`setoption name MultiPV value ${profile.multiPv}`);
    } else {
      setupCmds.push('setoption name UCI_LimitStrength value false');
      setupCmds.push('setoption name Skill Level value 20');
    }

    try {
      await spawnTrainerWorker(setupCmds);
    } catch (err) {
      updateBotUI(err.message || 'Could not start Stockfish bot.');
      stopCurrentMode(false);
      return;
    }

    if (mode !== 'bot' || !botState) return;

    const currentTurn = new window.Chess(window.KiyoBoard.getFen()).turn();
    if (currentTurn === botColor) {
      triggerBotTurn();
    } else {
      window.KiyoBoard.setInteractive(true, playerColor);
      updateBotUI(`Your turn (${playerColor === 'w' ? 'White' : 'Black'}) vs ${profile.name} (${profile.elo})`);
    }
  }

  async function triggerBotTurn() {
    if (mode !== 'bot' || !botState || botState.ended || !trainerWorker) return;

    const fen = window.KiyoBoard.getFen();
    const game = new window.Chess(fen);
    if (game.isGameOver()) {
      handleBotGameOver(game);
      return;
    }

    cancelBotThinking();
    const myToken = ++botTurnToken;
    botState.thinking = true;
    window.KiyoBoard.setInteractive(false, botState.playerColor);
    updateBotUI(`${botState.profile.name} is thinking…`);

    const startTime = Date.now();
    const goCmd =
      botState.profile.mode === 'skill'
        ? `go depth ${botState.profile.depth}`
        : `go movetime ${botState.profile.movetime}`;
    const multiPv = botState.profile.mode === 'skill' ? botState.profile.multiPv : 1;

    try {
      const res = await queryWorkerMove(trainerWorker, fen, goCmd, multiPv);
      if (res.aborted || myToken !== botTurnToken || mode !== 'bot' || !botState || botState.ended) return;

      const uci = pickBotUci(botState.profile, res);
      const elapsed = Date.now() - startTime;
      const waitMs = Math.max(0, 320 - elapsed);

      botReplyTimer = setTimeout(() => {
        botReplyTimer = null;
        if (myToken !== botTurnToken || mode !== 'bot' || !botState || botState.ended) return;
        botState.thinking = false;

        if (uci && uci.length >= 4) {
          window.KiyoBoard.makeMove(uci.slice(0, 2), uci.slice(2, 4), uci[4], { silentHook: true });
        }

        const afterGame = new window.Chess(window.KiyoBoard.getFen());
        if (afterGame.isGameOver()) {
          handleBotGameOver(afterGame);
        } else {
          window.KiyoBoard.setInteractive(true, botState.playerColor);
          updateBotUI(`Your turn (${botState.playerColor === 'w' ? 'White' : 'Black'}) vs ${botState.profile.name} (${botState.profile.elo})`);
        }
      }, waitMs);
    } catch (err) {
      if (myToken !== botTurnToken) return;
      console.error('[KiyoTrainer] Bot move error:', err);
      if (botState) botState.thinking = false;
      window.KiyoBoard.setInteractive(true, botState ? botState.playerColor : null);
      updateBotUI('Bot hit a snag — try your next move or restart.');
    }
  }

  function handleBotGameOver(game) {
    if (!botState) return;
    botState.ended = true;
    botState.thinking = false;
    terminateTrainerWorker();

    let summary = 'Game Over';
    if (game.isCheckmate()) {
      const winner = game.turn() === 'w' ? 'b' : 'w';
      summary = winner === botState.playerColor
        ? `Checkmate — You beat ${botState.profile.name} (${botState.profile.elo})!`
        : `Checkmate — ${botState.profile.name} (${botState.profile.elo}) wins.`;
    } else if (game.isStalemate()) {
      summary = 'Draw by stalemate.';
    } else if (game.isThreefoldRepetition()) {
      summary = 'Draw by repetition.';
    } else if (game.isInsufficientMaterial()) {
      summary = 'Draw — insufficient material.';
    } else {
      summary = 'Game drawn.';
    }

    exitBlindMode();
    mode = 'idle';
    updateBotUI(summary, true);
  }

  function botTakeback() {
    if (mode !== 'bot' || !botState || botState.ended || !window.KiyoBoard) return;
    const ply = window.KiyoBoard.getPly();
    if (ply === 0) return;

    const turn = new window.Chess(window.KiyoBoard.getFen()).turn();
    cancelBotThinking();

    if (turn === botState.botColor) {
      // Player moved & bot hasn't moved yet -> undo only player's move
      window.KiyoBoard.undo();
    } else {
      // Bot already replied -> undo both bot's move and player's move
      if (ply < 2) {
        updateBotUI(`Nothing to take back yet — it's your move vs ${botState.profile.name}`);
        return;
      }
      window.KiyoBoard.undo();
      window.KiyoBoard.undo();
    }

    window.KiyoBoard.setArrows([]);
    window.KiyoBoard.setInteractive(true, botState.playerColor);
    updateBotUI(`Move taken back — your turn vs ${botState.profile.name}`);
  }

  async function botHint() {
    if (mode !== 'bot' || !botState || botState.thinking || !trainerWorker || !window.KiyoBoard) return;
    const fen = window.KiyoBoard.getFen();
    const myToken = ++botTurnToken;
    botState.thinking = true;
    updateBotUI('Calculating a hint…');

    try {
      const res = await queryWorkerMove(trainerWorker, fen, 'go depth 11', 1);
      if (res.aborted || myToken !== botTurnToken || mode !== 'bot' || !botState) return;
      if (res.bestmove && res.bestmove.length >= 4) {
        const from = res.bestmove.slice(0, 2);
        const to = res.bestmove.slice(2, 4);
        window.KiyoBoard.setArrows([{ from, to, color: '#2fb83a', opacity: 0.9 }]);
        updateBotUI(`Hint: try moving from ${from} to ${to}.`);
      }
    } catch (_) {
      if (myToken === botTurnToken) updateBotUI('Could not fetch a hint right now.');
    } finally {
      if (myToken === botTurnToken && botState) botState.thinking = false;
    }
  }

  function resignBotGame() {
    if (mode !== 'bot' || !botState) return;
    const name = botState.profile.name;
    const elo = botState.profile.elo;
    playSound('gameEnd');
    terminateTrainerWorker();
    exitBlindMode();
    mode = 'idle';
    botState = null;
    updateBotUI(`You resigned against ${name} (${elo}).`, true);
  }

  function updateBotUI(statusText, showReviewPrompt = false) {
    const setupEl = document.getElementById('tr-bot-setup');
    const activeEl = document.getElementById('tr-bot-active');
    const statusEl = document.getElementById('tr-bot-status');
    const reviewCta = document.getElementById('tr-bot-review-btn');
    const titleEl = document.getElementById('tr-bot-match-title');

    const isActive = mode === 'bot' && botState;
    if (setupEl) setupEl.hidden = Boolean(isActive);
    if (activeEl) activeEl.hidden = !isActive;

    if (isActive && titleEl) {
      const sideLabel = botState.playerColor === 'w' ? 'White' : 'Black';
      titleEl.textContent = `You (${sideLabel}) vs ${botState.profile.name} (${botState.profile.elo})`;
    }

    if (statusEl) {
      statusEl.hidden = !statusText;
      statusEl.textContent = statusText || '';
    }

    if (reviewCta) {
      reviewCta.hidden = !showReviewPrompt;
    }
  }

  // ============================================================================
  // MODE 2: RETRY YOUR MISTAKES (INTERACTIVE DRILL)
  // ============================================================================

  function collectMistakes(sideFilter, includeInaccuracies) {
    const report = window.KiyoReview && typeof window.KiyoReview.getReport === 'function'
      ? window.KiyoReview.getReport()
      : null;

    if (!report || !Array.isArray(report.moves)) {
      return { ok: false, error: 'Run "Review Game" above first to find your mistakes.' };
    }

    const allowedClasses = new Set(['blunder', 'mistake']);
    if (includeInaccuracies) allowedClasses.add('inaccuracy');

    const items = report.moves
      .filter((m) => {
        if (!allowedClasses.has(m.classification)) return false;
        if (sideFilter === 'w' && m.color !== 'w') return false;
        if (sideFilter === 'b' && m.color !== 'b') return false;
        return Boolean(m.bestUci && report.fens[m.ply - 1]);
      })
      .map((m) => ({
        ply: m.ply,
        color: m.color,
        playedSan: m.san,
        playedUci: m.uci,
        classification: m.classification,
        bestUci: m.bestUci,
        bestSan: m.bestSan,
        evalBefore: m.evalBefore,
        fenBefore: report.fens[m.ply - 1]
      }));

    if (!items.length) {
      return { ok: false, error: 'No matching mistakes found for this filter — clean game!' };
    }

    return { ok: true, items, report };
  }

  async function startMistakeDrill() {
    if (!window.KiyoBoard || typeof window.Chess !== 'function') return;
    if (mode !== 'idle') stopCurrentMode(true);

    const sideSelect = document.getElementById('drill-side-select');
    const inaccCheck = document.getElementById('drill-include-inacc');

    const sideFilter = sideSelect ? sideSelect.value : 'both';
    const includeInacc = Boolean(inaccCheck && inaccCheck.checked);

    const collected = collectMistakes(sideFilter, includeInacc);
    if (!collected.ok) {
      setDrillStatus(collected.error, 'error');
      return;
    }

    // Snapshot current board game so Exit Drill restores everything cleanly
    const backup = {
      pgn: window.KiyoBoard.exportPgn(),
      ply: window.KiyoBoard.getPly(),
      flipped: window.KiyoBoard.isFlipped()
    };

    mode = 'drill';
    drillState = {
      items: collected.items,
      index: 0,
      solvedCount: 0,
      checking: false,
      solvedCurrent: false,
      backup
    };

    enterBlindMode();
    updateDrillPanelVisibility(true);
    setDrillStatus('Preparing Stockfish verifier…', 'info');

    try {
      await spawnTrainerWorker(['setoption name UCI_LimitStrength value false']);
    } catch (err) {
      setDrillStatus('Could not start Stockfish for drill verification.', 'error');
      exitMistakeDrill();
      return;
    }

    if (mode !== 'drill' || !drillState) return;
    loadCurrentDrillItem();
  }

  function loadCurrentDrillItem() {
    if (mode !== 'drill' || !drillState) return;
    const item = drillState.items[drillState.index];
    if (!item) return;

    drillState.checking = false;
    drillState.solvedCurrent = false;

    window.KiyoBoard.setBeforeMoveHook(null);
    window.KiyoBoard.loadFen(item.fenBefore);
    window.KiyoBoard.setFlipped(item.color === 'b');
    window.KiyoBoard.setArrows([]);
    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setInteractive(true, item.color);
    window.KiyoBoard.setBeforeMoveHook(handleDrillMoveAttempt);

    const progressEl = document.getElementById('tr-drill-progress');
    const promptEl = document.getElementById('tr-drill-prompt');
    const nextBtn = document.getElementById('tr-drill-next-btn');

    if (progressEl) {
      progressEl.textContent = `Mistake ${drillState.index + 1} of ${drillState.items.length} · Solved ${drillState.solvedCount}`;
    }

    if (promptEl) {
      const sideText = item.color === 'w' ? 'White' : 'Black';
      const label = item.classification.charAt(0).toUpperCase() + item.classification.slice(1);
      promptEl.innerHTML =
        `<strong>${escapeHtml(sideText)} to move</strong> — In the game you played ` +
        `<span class="tr-bad-move rv-txt-${item.classification}">${escapeHtml(formatMoveLabel(item.ply, item.playedSan))} (${escapeHtml(label)})</span>. ` +
        `Find a better move!`;
    }

    if (nextBtn) {
      nextBtn.hidden = true;
      nextBtn.textContent = drillState.index + 1 < drillState.items.length ? 'Next Mistake ▶' : 'Finish Drill ✓';
    }

    setDrillStatus('Play your move directly on the board.', 'info');
  }

  function handleDrillMoveAttempt({ from, to, promotion, fenBefore }) {
    if (mode !== 'drill' || !drillState || drillState.checking || drillState.solvedCurrent) {
      return false;
    }

    const item = drillState.items[drillState.index];
    if (!item) return false;

    const uci = `${from}${to}${promotion || ''}`;

    // 1. Exact same mistake from the game
    if (uci === item.playedUci) {
      playSound('illegal');
      setDrillStatus(`You played ${item.playedSan} in the game — try a stronger idea!`, 'error');
      return false;
    }

    // 2. Exact Stockfish #1 Best Move!
    if (uci === item.bestUci) {
      drillState.solvedCurrent = true;
      drillState.solvedCount++;
      window.KiyoBoard.setHintSquare(null);
      window.KiyoBoard.makeMove(from, to, promotion, { silentHook: true });
      window.KiyoBoard.setArrows([{ from, to, color: '#2fb83a', opacity: 0.92 }]);
      window.KiyoBoard.setInteractive(false, null);
      playSound('notify');
      setDrillStatus(`Spot on! ${item.bestSan} is Stockfish's #1 best move.`, 'success');
      showDrillNextButton();
      return false;
    }

    // 3. Alternative move — verify with Stockfish to see if it's nearly as strong!
    drillState.checking = true;
    window.KiyoBoard.setInteractive(false, null);
    setDrillStatus('Checking your move with Stockfish…', 'info');

    const testGame = new window.Chess(fenBefore);
    const moveObj = testGame.move({ from, to, promotion });
    if (!moveObj) {
      drillState.checking = false;
      window.KiyoBoard.setInteractive(true, item.color);
      return false;
    }

    const afterFen = testGame.fen();
    const isMate = testGame.isCheckmate();

    (async () => {
      try {
        let afterEval;
        if (isMate) {
          afterEval = { type: 'mate', value: 0, winner: item.color };
        } else {
          const res = await queryWorkerMove(trainerWorker, afterFen, 'go depth 10', 1);
          if (res.aborted) return;
          afterEval = res.lines[0] ? res.lines[0].eval : { type: 'cp', value: 0 };
        }

        if (mode !== 'drill' || !drillState) return;

        const wBefore = evalToWhiteWinPct(item.evalBefore);
        const wAfter = evalToWhiteWinPct(afterEval);
        const moverBefore = item.color === 'w' ? wBefore : 100 - wBefore;
        const moverAfter = item.color === 'w' ? wAfter : 100 - wAfter;
        const drop = Math.max(0, moverBefore - moverAfter);

        drillState.checking = false;

        if (drop <= 3.5 || isMate) {
          drillState.solvedCurrent = true;
          drillState.solvedCount++;
          window.KiyoBoard.setHintSquare(null);
          window.KiyoBoard.makeMove(from, to, promotion, { silentHook: true });
          window.KiyoBoard.setArrows([{ from, to, color: '#2fb83a', opacity: 0.92 }]);
          playSound('notify');
          setDrillStatus(`Strong alternative! ${moveObj.san} works great (Stockfish's #1 was ${item.bestSan}).`, 'success');
          showDrillNextButton();
        } else {
          playSound('illegal');
          window.KiyoBoard.setInteractive(true, item.color);
          setDrillStatus(`Not quite — ${moveObj.san} still loses advantage. Try another move or tap Hint!`, 'error');
        }
      } catch (_) {
        if (mode === 'drill' && drillState) {
          drillState.checking = false;
          window.KiyoBoard.setInteractive(true, item.color);
          setDrillStatus('Could not verify move — try again.', 'error');
        }
      }
    })();

    return false;
  }

  function showDrillNextButton() {
    const progressEl = document.getElementById('tr-drill-progress');
    const nextBtn = document.getElementById('tr-drill-next-btn');
    if (progressEl && drillState) {
      progressEl.textContent = `Mistake ${drillState.index + 1} of ${drillState.items.length} · Solved ${drillState.solvedCount}`;
    }
    if (nextBtn) nextBtn.hidden = false;
  }

  function drillHint() {
    if (mode !== 'drill' || !drillState || drillState.checking || drillState.solvedCurrent) return;
    const item = drillState.items[drillState.index];
    if (!item || !item.bestUci) return;
    const fromSq = item.bestUci.slice(0, 2);
    window.KiyoBoard.setHintSquare(fromSq);
    setDrillStatus(`Hint: Look closely at your piece on ${fromSq}.`, 'info');
  }

  function drillReveal() {
    if (mode !== 'drill' || !drillState || drillState.checking || drillState.solvedCurrent) return;
    const item = drillState.items[drillState.index];
    if (!item || !item.bestUci) return;

    drillState.solvedCurrent = true;
    const from = item.bestUci.slice(0, 2);
    const to = item.bestUci.slice(2, 4);
    const promo = item.bestUci[4];

    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.makeMove(from, to, promo, { silentHook: true });
    window.KiyoBoard.setArrows([{ from, to, color: '#2580ff', opacity: 0.92 }]);
    window.KiyoBoard.setInteractive(false, null);
    setDrillStatus(`Solution: ${item.bestSan} was the best move here.`, 'info');
    showDrillNextButton();
  }

  function drillNext() {
    if (mode !== 'drill' || !drillState) return;
    if (drillState.index + 1 < drillState.items.length) {
      drillState.index++;
      loadCurrentDrillItem();
    } else {
      const total = drillState.items.length;
      const solved = drillState.solvedCount;
      exitMistakeDrill();
      setDrillStatus(`Drill complete! You solved ${solved} / ${total} mistakes.`, 'success');
      playSound('notify');
    }
  }

  function exitMistakeDrill(skipRestore = false) {
    const backup = drillState ? drillState.backup : null;
    terminateTrainerWorker();
    mode = 'idle';
    drillState = null;

    exitBlindMode();
    updateDrillPanelVisibility(false);

    if (!skipRestore && backup && window.KiyoBoard && backup.pgn) {
      window.KiyoBoard.loadPgn(backup.pgn);
      window.KiyoBoard.setFlipped(backup.flipped);
      window.KiyoBoard.goToPly(backup.ply);
    }
  }

  function updateDrillPanelVisibility(active) {
    const setupEl = document.getElementById('tr-drill-setup');
    const activeEl = document.getElementById('tr-drill-active');
    if (setupEl) setupEl.hidden = active;
    if (activeEl) activeEl.hidden = !active;
  }

  function setDrillStatus(msg, type = 'info') {
    const el = document.getElementById('tr-drill-status');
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

  function refreshDrillPreview() {
    const summaryEl = document.getElementById('tr-drill-summary');
    const startBtn = document.getElementById('btn-start-drill');
    if (!summaryEl) return;

    const sideSelect = document.getElementById('drill-side-select');
    const inaccCheck = document.getElementById('drill-include-inacc');
    const res = collectMistakes(
      sideSelect ? sideSelect.value : 'both',
      Boolean(inaccCheck && inaccCheck.checked)
    );

    if (!res.ok) {
      summaryEl.textContent = res.error;
      if (startBtn) startBtn.disabled = true;
    } else {
      summaryEl.textContent = `${res.items.length} mistake${res.items.length === 1 ? '' : 's'} ready to drill from your reviewed game.`;
      if (startBtn) startBtn.disabled = false;
    }
  }

  // ---- Mode Cleanup & Tab Switching ----

  function stopCurrentMode(skipRestore = false) {
    if (mode === 'bot') {
      terminateTrainerWorker();
      exitBlindMode();
      mode = 'idle';
      botState = null;
      updateBotUI('');
    } else if (mode === 'drill') {
      exitMistakeDrill(skipRestore);
    }
  }

  function switchTab(tabName) {
    activeTab = tabName;
    const panel = document.getElementById('trainer-panel');
    if (!panel) return;

    panel.querySelectorAll('.tr-tab-btn').forEach((btn) => {
      const on = btn.dataset.trTab === tabName;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    panel.querySelectorAll('.tr-tab-body').forEach((body) => {
      body.hidden = body.dataset.trBody !== tabName;
    });

    if (tabName === 'drill') {
      refreshDrillPreview();
    }
  }

  // ---- Bootstrapping & Wiring ----

  function initUI() {
    const panel = document.getElementById('trainer-panel');
    if (!panel) return;

    panel.querySelectorAll('.tr-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.trTab));
    });

    // Bot buttons
    const startBotBtn = document.getElementById('btn-start-bot');
    const takebackBtn = document.getElementById('btn-bot-takeback');
    const hintBtn = document.getElementById('btn-bot-hint');
    const resignBtn = document.getElementById('btn-bot-resign');
    const reviewBotBtn = document.getElementById('tr-bot-review-btn');

    if (startBotBtn) startBotBtn.addEventListener('click', startBotGame);
    if (takebackBtn) takebackBtn.addEventListener('click', botTakeback);
    if (hintBtn) hintBtn.addEventListener('click', botHint);
    if (resignBtn) resignBtn.addEventListener('click', resignBotGame);
    if (reviewBotBtn) {
      reviewBotBtn.addEventListener('click', () => {
        if (window.KiyoReview && typeof window.KiyoReview.startReview === 'function') {
          reviewBotBtn.hidden = true;
          window.KiyoReview.startReview();
        }
      });
    }

    // Drill buttons
    const startDrillBtn = document.getElementById('btn-start-drill');
    const drillHintBtn = document.getElementById('tr-drill-hint-btn');
    const drillRevealBtn = document.getElementById('tr-drill-reveal-btn');
    const drillNextBtn = document.getElementById('tr-drill-next-btn');
    const drillExitBtn = document.getElementById('tr-drill-exit-btn');
    const sideSelect = document.getElementById('drill-side-select');
    const inaccCheck = document.getElementById('drill-include-inacc');

    if (startDrillBtn) startDrillBtn.addEventListener('click', startMistakeDrill);
    if (drillHintBtn) drillHintBtn.addEventListener('click', drillHint);
    if (drillRevealBtn) drillRevealBtn.addEventListener('click', drillReveal);
    if (drillNextBtn) drillNextBtn.addEventListener('click', drillNext);
    if (drillExitBtn) drillExitBtn.addEventListener('click', () => exitMistakeDrill(false));
    if (sideSelect) sideSelect.addEventListener('change', refreshDrillPreview);
    if (inaccCheck) inaccCheck.addEventListener('change', refreshDrillPreview);

    // Stop active training cleanly if user resets board or imports a new game
    const resetBtn = document.getElementById('btn-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (mode !== 'idle') stopCurrentMode(true);
      });
    }

    if (window.KiyoImport && typeof window.KiyoImport.onGameLoad === 'function') {
      window.KiyoImport.onGameLoad(() => {
        if (mode !== 'idle') stopCurrentMode(true);
        setTimeout(refreshDrillPreview, 30);
      });
    }

    if (window.KiyoReview && typeof window.KiyoReview.onReviewComplete === 'function') {
      window.KiyoReview.onReviewComplete(() => {
        refreshDrillPreview();
      });
    }

    refreshDrillPreview();
  }

  function bindBoardWhenReady(attempts = 0) {
    if (window.KiyoBoard && typeof window.KiyoBoard.onPositionChange === 'function') {
      window.KiyoBoard.onPositionChange((payload) => {
        if (mode !== 'bot' || !botState || botState.ended) return;

        const reason = payload.reason || 'update';
        if (reason === 'flip' || reason === 'undo' || reason === 'reset' || reason === 'load') {
          return;
        }

        const game = new window.Chess(payload.fen);

        if (reason === 'navigate') {
          const shouldResumeTip = resumeBotOnTip;
          resumeBotOnTip = false;
          cancelBotThinking();

          if (game.isGameOver()) {
            window.KiyoBoard.setInteractive(false, null);
            return;
          }

          if (game.turn() === botState.playerColor) {
            window.KiyoBoard.setInteractive(true, botState.playerColor);
            if (payload.ply < payload.totalPlies) {
              updateBotUI(`Viewing move history — play a move to branch, or ▶ to step forward.`);
            } else {
              updateBotUI(`Your turn (${botState.playerColor === 'w' ? 'White' : 'Black'}) vs ${botState.profile.name} (${botState.profile.elo})`);
            }
          } else if (shouldResumeTip && payload.ply === payload.totalPlies) {
            triggerBotTurn();
          } else {
            window.KiyoBoard.setInteractive(false, botState.playerColor);
            updateBotUI(`Viewing move history — click ▶ or ⏭ to return to your turn.`);
          }
          return;
        }

        // reason === 'move' (player or bot just executed a move)
        if (!botState.thinking) {
          if (game.isGameOver()) {
            handleBotGameOver(game);
          } else if (game.turn() === botState.botColor) {
            triggerBotTurn();
          }
        }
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

  window.KiyoTrainer = {
    startBotGame,
    startMistakeDrill,
    stop: () => stopCurrentMode(false),
    getMode: () => mode
  };
})();
