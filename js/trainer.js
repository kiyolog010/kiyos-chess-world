/* ============================================================================
   Kiyo's Chess World — js/trainer.js
   Phase 4 + Phase 6.2 Upgrade (Multi-Premove Chain Execution):
     - Tab 1: Play vs Stockfish (800–2600 Elo, Board-Docked Blitz/Rapid Clocks,
              Humanized Think Pacing, Multi-Premove Chains, Prev-Arrow Takeback)
     - Tab 2: Retry Mistakes Drill (Turns Game Review errors into interactive
              puzzles with Stockfish verification for strong alternatives)
   Exposes: window.KiyoTrainer
   ============================================================================ */

(function () {
  'use strict';

  const ENGINE_PATH = 'engine/stockfish-19-lite-single.js';
  const STORAGE_TC_KEY = 'kiyo_bot_time_control';

  const TIME_CONTROLS = [
    { value: '0+0',   label: 'Untimed',        baseMs: 0,           incMs: 0 },
    { value: '1+0',   label: '1+0 — Bullet',   baseMs: 60 * 1000,   incMs: 0 },
    { value: '3+0',   label: '3+0 — Blitz',    baseMs: 180 * 1000,  incMs: 0 },
    { value: '3+2',   label: '3+2 — Blitz',    baseMs: 180 * 1000,  incMs: 2000 },
    { value: '5+0',   label: '5+0 — Blitz',    baseMs: 300 * 1000,  incMs: 0 },
    { value: '5+3',   label: '5+3 — Blitz',    baseMs: 300 * 1000,  incMs: 3000 },
    { value: '10+0',  label: '10+0 — Rapid',   baseMs: 600 * 1000,  incMs: 0 },
    { value: '15+10', label: '15+10 — Rapid',  baseMs: 900 * 1000,  incMs: 10000 }
  ];

  // Shared trainer state
  let mode = 'idle'; // 'idle' | 'bot' | 'drill'
  let trainerWorker = null;
  let workerReady = false;
  let workerInitPromise = null;
  let workerQueue = Promise.resolve();
  let activeSearchAbort = null;
  let suppressPosHandler = false;

  // Saved analysis state to restore cleanly when leaving blind mode
  let savedEngineWasPaused = false;
  let savedLiveBadgesWasOn = true;

  // Bot match state
  let botActive = false;
  let botElo = 1400;
  let playerColor = 'w';
  let botColor = 'b';
  let botRequestId = 0;
  let botThinking = false;
  let botFinishedGame = false;
  let botMatchStartPly = 0;
  let lastHandledBotPly = -1;
  let premoveTimer = null;
  let botThinkDelayTimer = null;
  let botThinkDelayResolve = null;

  // Clock state (ms)
  let selectedTcValue = '0+0';
  try {
    const saved = localStorage.getItem(STORAGE_TC_KEY);
    if (saved && TIME_CONTROLS.some((tc) => tc.value === saved)) {
      selectedTcValue = saved;
    }
  } catch (_) {}

  let clockEnabled = false;
  let clocksVisible = false;
  let clockBaseMs = 0;
  let clockIncMs = 0;
  let clocks = { w: 0, b: 0 };
  let activeClockSide = null; // 'w' | 'b' | null
  let lastClockTickAt = 0;
  let clockInterval = null;
  let lowTimeBeeped = { w: false, b: false };

  // Mistake drill state
  let drillQueue = [];
  let drillIndex = 0;
  let drillSolvedCount = 0;
  let drillCurrentSolved = false;
  let drillVerifying = false;
  let drillRequestId = 0;

  // ---- Helpers ----

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function getLiveFen() {
    if (!window.KiyoBoard) return '';
    if (typeof window.KiyoBoard.getLiveFen === 'function') {
      return window.KiyoBoard.getLiveFen();
    }
    return window.KiyoBoard.getFen();
  }

  function syncPrevButtonForBotMode(isBotMatch) {
    const prevBtn = document.getElementById('btn-prev');
    if (!prevBtn) return;
    if (isBotMatch) {
      prevBtn.textContent = '↩';
      prevBtn.title = 'Take back move (Left Arrow)';
    } else {
      prevBtn.textContent = '◀';
      prevBtn.title = 'Previous move (Left Arrow)';
    }
  }

  function formatClockMs(ms) {
    const clamped = Math.max(0, ms);
    const totalTenths = Math.ceil(clamped / 100);
    const totalSeconds = Math.floor(totalTenths / 10);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    const tenths = totalTenths % 10;

    if (clamped < 20000) {
      return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
    }
    return `${mins}:${String(secs).padStart(2, '0')}`;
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

  function evalToWhiteWinPct(ev) {
    if (!ev) return 50;
    if (ev.type === 'mate') {
      if (ev.value > 0) return 100;
      if (ev.value < 0) return 0;
      return 50;
    }
    const clamped = Math.max(-2500, Math.min(2500, ev.value || 0));
    return Math.max(0, Math.min(100, 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1)));
  }

  function getBotEngineSearchMs() {
    if (!clockEnabled) {
      if (botElo <= 1100) return 360;
      if (botElo <= 1700) return 520;
      return 680;
    }
    const rem = clocks[botColor];
    if (rem < 8000) return 120;
    if (rem < 20000) return 200;
    if (botElo <= 1100) return 280;
    if (botElo <= 1700) return 420;
    return 560;
  }

  function computeHumanThinkDelayMs(fen, chosenUci) {
    if (!clockEnabled) {
      return Math.round(randRange(420, 780));
    }

    const rem = clocks[botColor];
    if (rem <= 0) return 0;

    if (rem < 6000) {
      return Math.min(rem * 0.35, Math.round(randRange(180, 420)));
    }
    if (rem < 18000) {
      return Math.min(rem * 0.25, Math.round(randRange(320, 950)));
    }

    const hist = window.KiyoBoard ? window.KiyoBoard.getHistory() : [];
    const ply = hist.length;
    const lastMove = ply > 0 ? hist[ply - 1] : null;

    let legalCount = 20;
    let isRecapture = false;
    let isMateMove = false;

    if (typeof window.Chess === 'function' && chosenUci && chosenUci.length >= 4) {
      try {
        const g = new window.Chess(fen);
        legalCount = g.moves().length;
        const applied = g.move({
          from: chosenUci.slice(0, 2),
          to: chosenUci.slice(2, 4),
          promotion: chosenUci.length >= 5 ? chosenUci[4] : undefined
        });
        if (applied) {
          isMateMove = g.isCheckmate();
          if (lastMove && lastMove.captured && applied.captured && applied.to === lastMove.to) {
            isRecapture = true;
          }
        }
      } catch (_) {}
    }

    if (legalCount <= 1) {
      return Math.round(randRange(240, 520));
    }

    if (isMateMove) {
      return Math.round(randRange(350, 780));
    }

    const estMovesLeft = Math.max(14, 34 - Math.floor(ply / 2));
    const baseShare = (rem / estMovesLeft) + clockIncMs * 0.65;

    const hardCap = clockBaseMs <= 60000
      ? 3600
      : clockBaseMs <= 180000
      ? 9200
      : clockBaseMs <= 300000
      ? 11500
      : 14500;

    if (isRecapture) {
      const cap = Math.min(1600, baseShare * 0.45);
      return Math.round(Math.max(380, randRange(cap * 0.55, cap)));
    }

    if (ply < 8) {
      const openFactor = ply < 4 ? randRange(0.14, 0.30) : randRange(0.22, 0.48);
      return Math.round(Math.min(2600, Math.max(420, baseShare * openFactor)));
    }

    let mult;
    const roll = Math.random();
    if (roll < 0.22) {
      mult = randRange(0.32, 0.58);
    } else if (roll < 0.82) {
      mult = randRange(0.58, 1.18);
    } else {
      mult = randRange(1.25, 1.85);
    }

    const yourRem = clocks[playerColor];
    if (rem > yourRem + 20000 && rem > 30000) {
      mult *= 1.18;
    }

    const rawMs = baseShare * mult;
    const safeMax = Math.min(hardCap, rem * 0.22);
    return Math.round(Math.max(480, Math.min(safeMax, rawMs)));
  }

  function cancelBotThinkDelay() {
    if (botThinkDelayTimer) {
      clearTimeout(botThinkDelayTimer);
      botThinkDelayTimer = null;
    }
    if (botThinkDelayResolve) {
      const resolve = botThinkDelayResolve;
      botThinkDelayResolve = null;
      resolve(false);
    }
  }

  function waitBotDelay(ms, myReqId) {
    cancelBotThinkDelay();
    return new Promise((resolve) => {
      botThinkDelayResolve = resolve;
      botThinkDelayTimer = setTimeout(() => {
        botThinkDelayTimer = null;
        botThinkDelayResolve = null;
        resolve(botActive && myReqId === botRequestId);
      }, ms);
    });
  }

  function hasMatingMaterial(fen, color) {
    if (typeof window.Chess !== 'function') return true;
    try {
      const g = new window.Chess(fen);
      const board = g.board();
      let minorCount = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (!p || p.color !== color || p.type === 'k') continue;
          if (p.type === 'p' || p.type === 'r' || p.type === 'q') return true;
          minorCount++;
        }
      }
      return minorCount >= 2;
    } catch (_) {
      return true;
    }
  }

  // ---- Dedicated Trainer Stockfish Worker ----

  function terminateWorker() {
    cancelBotThinkDelay();
    if (activeSearchAbort) {
      try { activeSearchAbort(); } catch (_) {}
      activeSearchAbort = null;
    }
    if (trainerWorker) {
      try { trainerWorker.terminate(); } catch (_) {}
      trainerWorker = null;
    }
    workerReady = false;
    workerInitPromise = null;
  }

  function ensureWorker() {
    if (trainerWorker && workerReady) return Promise.resolve(trainerWorker);
    if (workerInitPromise) return workerInitPromise;

    workerInitPromise = new Promise((resolve, reject) => {
      let w;
      try {
        w = new Worker(ENGINE_PATH);
      } catch (err) {
        workerInitPromise = null;
        reject(new Error('Could not start Stockfish trainer worker.'));
        return;
      }

      let stage = 'uci';
      const timer = setTimeout(() => {
        try { w.terminate(); } catch (_) {}
        workerInitPromise = null;
        reject(new Error('Stockfish trainer timed out.'));
      }, 15000);

      w.onerror = (err) => {
        clearTimeout(timer);
        try { w.terminate(); } catch (_) {}
        workerInitPromise = null;
        reject(new Error(err.message || 'Stockfish trainer error.'));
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
          trainerWorker = w;
          workerReady = true;
          resolve(w);
        }
      };

      w.postMessage('uci');
    });

    return workerInitPromise;
  }

  function waitReady(w) {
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

  function runWorkerTask(fn) {
    const task = workerQueue.then(async () => {
      const w = await ensureWorker();
      return fn(w);
    });
    workerQueue = task.catch(() => {});
    return task;
  }

  function configureWorkerStrength(w, eloOrNull) {
    if (eloOrNull == null) {
      w.postMessage('setoption name UCI_LimitStrength value false');
      w.postMessage('setoption name Skill Level value 20');
    } else if (eloOrNull >= 1320) {
      w.postMessage('setoption name UCI_LimitStrength value true');
      w.postMessage(`setoption name UCI_Elo value ${Math.min(2850, eloOrNull)}`);
    } else {
      w.postMessage('setoption name UCI_LimitStrength value false');
      const skill = eloOrNull <= 800 ? 0 : 2;
      w.postMessage(`setoption name Skill Level value ${skill}`);
    }
  }

  function searchOnWorker(w, fen, goCmd) {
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
      }, 10000);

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
          eval: bestEval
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

  // ---- Blind Mode Management ----

  function enterBlindMode() {
    if (!document.body.classList.contains('kiyo-training-blind')) {
      savedEngineWasPaused =
        window.KiyoEngine && typeof window.KiyoEngine.isPaused === 'function'
          ? window.KiyoEngine.isPaused()
          : false;
      savedLiveBadgesWasOn =
        window.KiyoReview && typeof window.KiyoReview.isLiveEnabled === 'function'
          ? window.KiyoReview.isLiveEnabled()
          : true;
    }

    document.body.classList.add('kiyo-training-blind');
    if (window.KiyoEngine && typeof window.KiyoEngine.pause === 'function') {
      window.KiyoEngine.pause();
    }
    if (window.KiyoReview && typeof window.KiyoReview.setLiveEnabled === 'function') {
      window.KiyoReview.setLiveEnabled(false);
    }
    if (window.KiyoBoard) {
      window.KiyoBoard.setArrows([]);
      window.KiyoBoard.setHintSquare(null);
      if (typeof window.KiyoBoard.setStatusOverride === 'function') {
        window.KiyoBoard.setStatusOverride(null);
      }
      if (typeof window.KiyoBoard.setLockedBoardClickHook === 'function') {
        window.KiyoBoard.setLockedBoardClickHook(null);
      }
    }
  }

  function exitBlindMode() {
    document.body.classList.remove('kiyo-training-blind');
    syncPrevButtonForBotMode(false);
    if (window.KiyoBoard) {
      window.KiyoBoard.setBeforeMoveHook(null);
      window.KiyoBoard.setNavigationHook(null);
      if (typeof window.KiyoBoard.setLockedBoardClickHook === 'function') {
        window.KiyoBoard.setLockedBoardClickHook(null);
      }
      if (typeof window.KiyoBoard.setStatusOverride === 'function') {
        window.KiyoBoard.setStatusOverride(null);
      }
      window.KiyoBoard.setHintSquare(null);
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

  // ---- UI Injection: Time Control Picker + Board-Docked Clocks (under g1 / h1) ----

  function injectClockUI() {
    const setupGrid = document.getElementById('tr-bot-setup');
    const startBtn = document.getElementById('btn-start-bot');
    if (setupGrid && !document.getElementById('bot-time-select')) {
      const tcField = document.createElement('div');
      tcField.className = 'tr-field';

      const optionsHtml = TIME_CONTROLS.map(
        (tc) => `<option value="${tc.value}"${tc.value === selectedTcValue ? ' selected' : ''}>${tc.label}</option>`
      ).join('');

      tcField.innerHTML = `
        <label for="bot-time-select">Clock</label>
        <select id="bot-time-select" class="rv-depth-select">${optionsHtml}</select>
      `;

      if (startBtn && startBtn.parentNode === setupGrid) {
        setupGrid.insertBefore(tcField, startBtn);
      } else {
        setupGrid.appendChild(tcField);
      }

      const tcSel = document.getElementById('bot-time-select');
      if (tcSel) {
        tcSel.addEventListener('change', () => {
          selectedTcValue = tcSel.value;
          try { localStorage.setItem(STORAGE_TC_KEY, selectedTcValue); } catch (_) {}
        });
      }
    }

    const controlsBar = document.querySelector('.controls-bar');
    const existingDock = document.getElementById('tr-clocks-row');
    if (existingDock) existingDock.remove();

    if (controlsBar) {
      const clocksDock = document.createElement('div');
      clocksDock.id = 'tr-clocks-row';
      clocksDock.className = 'board-clocks-dock';
      clocksDock.hidden = true;
      clocksDock.innerHTML = `
        <div class="board-clock-pill" id="tr-clock-bot" title="Stockfish clock">
          <span class="board-clock-meta">
            <span class="kiyo-color-dot" id="tr-clock-bot-dot"></span>
            <span id="tr-clock-bot-name">BOT</span>
          </span>
          <span class="board-clock-time" id="tr-clock-bot-time">5:00</span>
        </div>
        <div class="board-clock-pill" id="tr-clock-you" title="Your clock">
          <span class="board-clock-meta">
            <span class="kiyo-color-dot" id="tr-clock-you-dot"></span>
            <span>YOU</span>
          </span>
          <span class="board-clock-time" id="tr-clock-you-time">5:00</span>
        </div>
      `;
      controlsBar.appendChild(clocksDock);
    }

    const activeBox = document.getElementById('tr-bot-active');
    if (activeBox && !document.getElementById('tr-premove-hint')) {
      const tip = document.createElement('div');
      tip.id = 'tr-premove-hint';
      tip.className = 'tr-premove-hint';
      tip.textContent = 'Tip: Drag or click pieces while the bot thinks to chain multiple premoves · Right-click to clear.';
      activeBox.appendChild(tip);
    }
  }

  // ---- Clock Engine ----

  function stopClocks() {
    if (clockInterval) {
      clearInterval(clockInterval);
      clockInterval = null;
    }
    activeClockSide = null;
  }

  function hideClocks() {
    stopClocks();
    clocksVisible = false;
    renderClockDisplay();
  }

  function renderClockDisplay() {
    const dock = document.getElementById('tr-clocks-row');
    const controlsBar = document.querySelector('.controls-bar');
    const show = Boolean(clockEnabled && clocksVisible);

    if (controlsBar) {
      controlsBar.classList.toggle('has-clocks', show);
    }
    if (!dock) return;
    dock.hidden = !show;
    if (!show) return;

    const youCard = document.getElementById('tr-clock-you');
    const botCard = document.getElementById('tr-clock-bot');
    const youTime = document.getElementById('tr-clock-you-time');
    const botTime = document.getElementById('tr-clock-bot-time');
    const youDot = document.getElementById('tr-clock-you-dot');
    const botDot = document.getElementById('tr-clock-bot-dot');
    const botName = document.getElementById('tr-clock-bot-name');

    if (youDot) youDot.className = `kiyo-color-dot ${playerColor === 'w' ? 'kiyo-dot-white' : 'kiyo-dot-black'}`;
    if (botDot) botDot.className = `kiyo-color-dot ${botColor === 'w' ? 'kiyo-dot-white' : 'kiyo-dot-black'}`;
    if (botName) botName.textContent = `BOT ${botElo}`;

    if (youTime) youTime.textContent = formatClockMs(clocks[playerColor]);
    if (botTime) botTime.textContent = formatClockMs(clocks[botColor]);

    if (youCard) {
      youCard.classList.toggle('is-active', botActive && activeClockSide === playerColor);
      youCard.classList.toggle('is-low', clocks[playerColor] > 0 && clocks[playerColor] < 20000);
      youCard.classList.toggle('is-flagged', clocks[playerColor] <= 0);
    }
    if (botCard) {
      botCard.classList.toggle('is-active', botActive && activeClockSide === botColor);
      botCard.classList.toggle('is-low', clocks[botColor] > 0 && clocks[botColor] < 20000);
      botCard.classList.toggle('is-flagged', clocks[botColor] <= 0);
    }
  }

  function tickClocks() {
    if (!clockEnabled || !botActive || !activeClockSide) return;
    const now = performance.now();
    const dt = now - lastClockTickAt;
    lastClockTickAt = now;

    clocks[activeClockSide] = Math.max(0, clocks[activeClockSide] - dt);

    if (clocks[activeClockSide] > 0 && clocks[activeClockSide] < 10000 && !lowTimeBeeped[activeClockSide]) {
      lowTimeBeeped[activeClockSide] = true;
      if (activeClockSide === playerColor && window.KiyoSound) {
        window.KiyoSound.play('check');
      }
    }

    renderClockDisplay();

    if (clocks[activeClockSide] <= 0) {
      handleFlagFall(activeClockSide);
    }
  }

  function startClocksForSide(sideToMove) {
    stopClocks();
    clocksVisible = clockEnabled;
    if (!clockEnabled) {
      renderClockDisplay();
      return;
    }
    activeClockSide = sideToMove;
    lastClockTickAt = performance.now();
    renderClockDisplay();
    clockInterval = setInterval(tickClocks, 80);
  }

  function switchClockAfterMove(moverColor, isPremove = false) {
    if (!clockEnabled || !botActive) return true;
    const now = performance.now();
    if (!isPremove && activeClockSide === moverColor) {
      clocks[moverColor] = Math.max(0, clocks[moverColor] - (now - lastClockTickAt));
    }
    if (clocks[moverColor] <= 0) {
      renderClockDisplay();
      handleFlagFall(moverColor);
      return false;
    }
    clocks[moverColor] += clockIncMs;
    activeClockSide = moverColor === 'w' ? 'b' : 'w';
    lastClockTickAt = now;
    renderClockDisplay();
    return true;
  }

  function handleFlagFall(flaggedColor) {
    if (!botActive) return;
    const winnerColor = flaggedColor === 'w' ? 'b' : 'w';
    const fen = getLiveFen();
    const canMate = hasMatingMaterial(fen, winnerColor);

    if (window.KiyoSound) window.KiyoSound.play('gameEnd');

    if (!canMate) {
      finishBotMatch('Draw — timeout vs insufficient material.', 'info');
    } else if (flaggedColor === playerColor) {
      finishBotMatch(`Time out — Stockfish (${botElo}) wins on time.`, 'error');
    } else {
      finishBotMatch(`Bot flagged! You beat Stockfish (${botElo}) on time!`, 'success');
    }
  }

  // ---- Status Helpers ----

  function setBotStatus(msg, type = 'info') {
    const el = document.getElementById('tr-bot-status');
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

  function updateBotPanelUI() {
    const setupEl = document.getElementById('tr-bot-setup');
    const activeEl = document.getElementById('tr-bot-active');
    const reviewBtn = document.getElementById('tr-bot-review-btn');
    const titleEl = document.getElementById('tr-bot-match-title');

    if (setupEl) setupEl.hidden = botActive;
    if (activeEl) activeEl.hidden = !botActive;
    if (reviewBtn) reviewBtn.hidden = !botFinishedGame || botActive;

    if (botActive && titleEl) {
      const tcMeta = TIME_CONTROLS.find((t) => t.value === selectedTcValue);
      const tcTag = tcMeta && tcMeta.baseMs > 0 ? ` · ${tcMeta.value}` : '';
      titleEl.textContent = `You (${playerColor === 'w' ? 'White' : 'Black'}) vs Stockfish ${botElo}${tcTag}`;
    }

    renderClockDisplay();
  }

  // ---- Safe Live-Board Return & Self-Healing Sync ----

  function syncLiveBotInteractivity() {
    if (!botActive || !window.KiyoBoard) return;

    if (typeof window.KiyoBoard.setStatusOverride === 'function') {
      window.KiyoBoard.setStatusOverride(null);
    }
    if (typeof window.KiyoBoard.setLockedBoardClickHook === 'function') {
      window.KiyoBoard.setLockedBoardClickHook(null);
    }
    window.KiyoBoard.setInteractive(true, playerColor);
    window.KiyoBoard.setPremoveEnabled(true);

    const liveFen = getLiveFen();
    if (liveFen && typeof window.Chess === 'function') {
      try {
        const g = new window.Chess(liveFen);
        if (!g.isGameOver()) {
          if (clockEnabled && activeClockSide !== g.turn()) {
            activeClockSide = g.turn();
            lastClockTickAt = performance.now();
            renderClockDisplay();
          }
          if (g.turn() === botColor && !botThinking) {
            setBotStatus(`Stockfish (${botElo}) is thinking…`, 'info');
            requestBotMove();
            return;
          }
        }
      } catch (_) {}
    }

    setBotStatus(botThinking ? `Stockfish (${botElo}) is thinking…` : 'Your turn.', 'info');
  }

  function returnToLiveBotMatch() {
    if (!botActive || !window.KiyoBoard) return;
    const hist = window.KiyoBoard.getHistory();
    if (window.KiyoBoard.getPly() < hist.length) {
      window.KiyoBoard.goToPly(hist.length, { silent: true, skipAnim: false });
    } else {
      syncLiveBotInteractivity();
    }
  }

  // ---- Tab 1: Play vs Stockfish Bot ----

  function startBotGame() {
    if (!window.KiyoBoard || typeof window.Chess !== 'function') return;

    stop();

    const eloSel = document.getElementById('bot-elo-select');
    const colorSel = document.getElementById('bot-color-select');
    const startSel = document.getElementById('bot-start-select');
    const timeSel = document.getElementById('bot-time-select');

    botElo = parseInt(eloSel ? eloSel.value : '1400', 10) || 1400;
    const rawColor = colorSel ? colorSel.value : 'w';
    playerColor = rawColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : rawColor;
    botColor = playerColor === 'w' ? 'b' : 'w';

    selectedTcValue = timeSel ? timeSel.value : selectedTcValue;
    const tcObj = TIME_CONTROLS.find((t) => t.value === selectedTcValue) || TIME_CONTROLS[0];
    clockEnabled = tcObj.baseMs > 0;
    clocksVisible = clockEnabled;
    clockBaseMs = tcObj.baseMs;
    clockIncMs = tcObj.incMs;
    clocks = { w: tcObj.baseMs, b: tcObj.baseMs };
    lowTimeBeeped = { w: false, b: false };

    const startMode = startSel ? startSel.value : 'new';

    mode = 'bot';
    botActive = true;
    botFinishedGame = false;
    botThinking = false;
    botRequestId++;

    enterBlindMode();

    suppressPosHandler = true;
    try {
      if (startMode === 'new') {
        if (window.KiyoReview && typeof window.KiyoReview.clearReview === 'function') {
          window.KiyoReview.clearReview();
        }
        window.KiyoBoard.resetBoard();
      } else {
        const hist = window.KiyoBoard.getHistory();
        if (window.KiyoBoard.getPly() < hist.length) {
          window.KiyoBoard.goToPly(hist.length, { silent: true, skipAnim: true });
        }
      }
      window.KiyoBoard.setFlipped(playerColor === 'b');
      window.KiyoBoard.clearPremove();
      window.KiyoBoard.setInteractive(true, playerColor);
      window.KiyoBoard.setPremoveEnabled(true);
      botMatchStartPly = window.KiyoBoard.getHistory().length;
      lastHandledBotPly = botMatchStartPly;
    } finally {
      suppressPosHandler = false;
    }

    const g = new window.Chess(getLiveFen());
    if (g.isGameOver()) {
      finishBotMatch('This position is already over. Reset the board to start a new game.', 'info');
      return;
    }

    // Turn the Previous button (◀ / Left Arrow) directly into Takeback during active bot matches
    syncPrevButtonForBotMode(true);
    window.KiyoBoard.setNavigationHook((action) => {
      if (!botActive) return false;
      if (action === 'prev') {
        takebackBotMove();
        return true;
      }
      return false;
    });

    updateBotPanelUI();
    startClocksForSide(g.turn());

    if (g.turn() === botColor) {
      setBotStatus(`Stockfish (${botElo}) is thinking…`, 'info');
      requestBotMove();
    } else {
      setBotStatus('Your turn — play a move on the board.', 'info');
    }
  }

  function checkAndHandleBotGameOver() {
    if (!window.KiyoBoard || typeof window.Chess !== 'function') return false;
    const g = new window.Chess(getLiveFen());
    if (!g.isGameOver()) return false;

    if (g.isCheckmate()) {
      const winner = g.turn() === 'w' ? 'b' : 'w';
      if (winner === playerColor) {
        finishBotMatch(`Checkmate! You beat Stockfish (${botElo})!`, 'success');
      } else {
        finishBotMatch(`Checkmate — Stockfish (${botElo}) wins.`, 'error');
      }
    } else if (g.isStalemate()) {
      finishBotMatch('Draw by stalemate.', 'info');
    } else if (g.isThreefoldRepetition()) {
      finishBotMatch('Draw by threefold repetition.', 'info');
    } else if (g.isInsufficientMaterial()) {
      finishBotMatch('Draw — insufficient material.', 'info');
    } else {
      finishBotMatch('Game drawn.', 'info');
    }
    return true;
  }

  function finishBotMatch(message, type = 'info') {
    botActive = false;
    botThinking = false;
    botRequestId++;
    lastHandledBotPly = -1;
    clearTimeout(premoveTimer);
    cancelBotThinkDelay();
    stopClocks();

    if (activeSearchAbort) {
      try { activeSearchAbort(); } catch (_) {}
    }

    const histLen = window.KiyoBoard ? window.KiyoBoard.getHistory().length : 0;
    botFinishedGame = histLen > 0;
    clocksVisible = clockEnabled;
    mode = 'idle';

    exitBlindMode();
    updateBotPanelUI();
    setBotStatus(message, type);
  }

  function requestBotMove() {
    if (!botActive || !window.KiyoBoard) return;
    const myReqId = ++botRequestId;
    const fen = getLiveFen();
    botThinking = true;

    const searchStartAt = performance.now();
    const searchMs = getBotEngineSearchMs();

    (async () => {
      const res = await runWorkerTask(async (w) => {
        if (myReqId !== botRequestId || !botActive) return null;
        configureWorkerStrength(w, botElo);
        await waitReady(w);
        if (myReqId !== botRequestId || !botActive) return null;
        return searchOnWorker(w, fen, `go movetime ${searchMs}`);
      });

      if (!res || !res.bestUci || myReqId !== botRequestId || !botActive) return;

      const targetTotalMs = computeHumanThinkDelayMs(fen, res.bestUci);
      const elapsed = performance.now() - searchStartAt;
      const extraWait = Math.max(0, Math.round(targetTotalMs - elapsed));

      if (extraWait > 0) {
        const stillValid = await waitBotDelay(extraWait, myReqId);
        if (!stillValid || myReqId !== botRequestId || !botActive) return;
      }

      botThinking = false;

      const hist = window.KiyoBoard.getHistory();
      if (window.KiyoBoard.getPly() < hist.length) {
        suppressPosHandler = true;
        if (typeof window.KiyoBoard.setStatusOverride === 'function') {
          window.KiyoBoard.setStatusOverride(null);
        }
        if (typeof window.KiyoBoard.setLockedBoardClickHook === 'function') {
          window.KiyoBoard.setLockedBoardClickHook(null);
        }
        window.KiyoBoard.goToPly(hist.length, { silent: true, skipAnim: true });
        suppressPosHandler = false;
      }

      if (clockEnabled) {
        const stillAlive = switchClockAfterMove(botColor, false);
        if (!stillAlive) return;
      }

      const uci = res.bestUci;
      suppressPosHandler = true;
      try {
        window.KiyoBoard.makeMove(uci.slice(0, 2), uci.slice(2, 4), uci.length >= 5 ? uci[4] : undefined, {
          silentHook: true,
          skipAnim: false,
          keepPremoves: true
        });
        lastHandledBotPly = window.KiyoBoard.getHistory().length;
        window.KiyoBoard.setHintSquare(null);
        if (typeof window.KiyoBoard.setStatusOverride === 'function') {
          window.KiyoBoard.setStatusOverride(null);
        }
        if (typeof window.KiyoBoard.setLockedBoardClickHook === 'function') {
          window.KiyoBoard.setLockedBoardClickHook(null);
        }
        window.KiyoBoard.setInteractive(true, playerColor);
        window.KiyoBoard.setPremoveEnabled(true);
      } finally {
        suppressPosHandler = false;
      }

      if (checkAndHandleBotGameOver()) {
        window.KiyoBoard.clearPremove();
        return;
      }

      // Pop only the front premove from the FIFO chain; keep the rest intact for future turns
      const pm = window.KiyoBoard.shiftPremove
        ? window.KiyoBoard.shiftPremove()
        : (window.KiyoBoard.getPremove ? window.KiyoBoard.getPremove() : null);

      if (pm) {
        const curFen = getLiveFen();
        let legalMoveReady = false;
        let promo = pm.promotion;

        try {
          const checkGame = new window.Chess(curFen);
          const piece = checkGame.get(pm.from);
          if (piece && piece.type === 'p' && ((piece.color === 'w' && pm.to[1] === '8') || (piece.color === 'b' && pm.to[1] === '1'))) {
            promo = promo || 'q';
          }
          const legalCheck = checkGame.move({ from: pm.from, to: pm.to, promotion: promo });
          legalMoveReady = Boolean(legalCheck);
        } catch (_) {
          legalMoveReady = false;
        }

        if (legalMoveReady) {
          clearTimeout(premoveTimer);
          premoveTimer = setTimeout(() => {
            if (!botActive || myReqId !== botRequestId) return;
            suppressPosHandler = true;
            let executed = null;
            try {
              executed = window.KiyoBoard.makeMove(pm.from, pm.to, promo, {
                skipAnim: false,
                keepPremoves: true
              });
              if (executed) {
                lastHandledBotPly = window.KiyoBoard.getHistory().length;
              }
            } finally {
              suppressPosHandler = false;
            }
            if (executed) {
              onPlayerMoveInBotMatch(true);
            } else {
              window.KiyoBoard.clearPremove();
              setBotStatus('Premove canceled — your turn.', 'info');
            }
          }, 45);
          return;
        }

        // Illegal premove breaks the rest of the chain cleanly
        window.KiyoBoard.clearPremove();
        setBotStatus('Premove canceled — your turn.', 'info');
        return;
      }

      setBotStatus('Your turn.', 'info');
    })().catch((err) => {
      if (myReqId === botRequestId && botActive) {
        botThinking = false;
        setBotStatus(err.message || 'Bot hit an error.', 'error');
      }
    });
  }

  function onPlayerMoveInBotMatch(wasPremove = false) {
    if (!botActive || !window.KiyoBoard) return;
    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setArrows([]);

    if (clockEnabled) {
      const stillAlive = switchClockAfterMove(playerColor, wasPremove);
      if (!stillAlive) return;
    }

    if (checkAndHandleBotGameOver()) {
      window.KiyoBoard.clearPremove();
      return;
    }

    const g = new window.Chess(getLiveFen());
    if (g.turn() === botColor) {
      setBotStatus(`Stockfish (${botElo}) is thinking…`, 'info');
      requestBotMove();
    }
  }

  function takebackBotMove() {
    if (!botActive || !window.KiyoBoard) return;
    const hist = window.KiyoBoard.getHistory();
    const pliesPlayed = hist.length - botMatchStartPly;
    const liveG = new window.Chess(getLiveFen());
    const needTwo = liveG.turn() === playerColor;

    if (pliesPlayed <= 0 || (needTwo && pliesPlayed < 2)) {
      if (window.KiyoBoard.getPly() < hist.length) {
        returnToLiveBotMatch();
      }
      setBotStatus('No move to take back yet.', 'info');
      return;
    }

    botRequestId++;
    botThinking = false;
    clearTimeout(premoveTimer);
    cancelBotThinkDelay();
    if (activeSearchAbort) {
      try { activeSearchAbort(); } catch (_) {}
    }

    window.KiyoBoard.clearPremove();
    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setArrows([]);
    if (typeof window.KiyoBoard.setStatusOverride === 'function') {
      window.KiyoBoard.setStatusOverride(null);
    }
    if (typeof window.KiyoBoard.setLockedBoardClickHook === 'function') {
      window.KiyoBoard.setLockedBoardClickHook(null);
    }

    suppressPosHandler = true;
    try {
      if (window.KiyoBoard.getPly() < hist.length) {
        window.KiyoBoard.goToPly(hist.length, { silent: true, skipAnim: true });
      }
      if (needTwo) {
        window.KiyoBoard.undo();
        window.KiyoBoard.undo();
      } else {
        window.KiyoBoard.undo();
      }
      lastHandledBotPly = window.KiyoBoard.getHistory().length;
      window.KiyoBoard.setInteractive(true, playerColor);
      window.KiyoBoard.setPremoveEnabled(true);
    } finally {
      suppressPosHandler = false;
    }

    const afterG = new window.Chess(getLiveFen());
    if (clockEnabled) {
      activeClockSide = afterG.turn();
      lastClockTickAt = performance.now();
      renderClockDisplay();
    }

    if (afterG.turn() === botColor) {
      setBotStatus(`Takeback done — Stockfish (${botElo}) is thinking…`, 'info');
      requestBotMove();
    } else {
      setBotStatus('Takeback done — play a new move.', 'info');
    }
  }

  function showBotHint() {
    if (!botActive || !window.KiyoBoard || botThinking) return;
    const hist = window.KiyoBoard.getHistory();
    if (window.KiyoBoard.getPly() < hist.length) {
      returnToLiveBotMatch();
    }

    const fen = getLiveFen();
    const g = new window.Chess(fen);
    if (g.turn() !== playerColor) return;

    const myReqId = botRequestId;
    setBotStatus('Finding a hint…', 'info');

    runWorkerTask(async (w) => {
      if (!botActive || myReqId !== botRequestId) return;
      configureWorkerStrength(w, null);
      await waitReady(w);
      if (!botActive || myReqId !== botRequestId) return;

      const res = await searchOnWorker(w, fen, 'go depth 12');
      if (!res || !res.bestUci || !botActive || myReqId !== botRequestId) return;

      const fromSq = res.bestUci.slice(0, 2);
      const toSq = res.bestUci.slice(2, 4);
      window.KiyoBoard.setHintSquare(fromSq);
      window.KiyoBoard.setArrows([{ from: fromSq, to: toSq, color: '#e3a71e', opacity: 0.85 }]);
      setBotStatus(`Hint: Consider moving the piece on ${fromSq.toUpperCase()}.`, 'info');
    }).catch(() => {});
  }

  function resignBotMatch() {
    if (!botActive) return;
    if (window.KiyoSound) window.KiyoSound.play('gameEnd');
    finishBotMatch(`You resigned — Stockfish (${botElo}) wins.`, 'error');
  }

  // ---- Tab 2: Retry Mistakes Drill ----

  function collectDrillCandidates() {
    const report =
      window.KiyoReview && typeof window.KiyoReview.getReport === 'function'
        ? window.KiyoReview.getReport()
        : null;
    if (!report || !Array.isArray(report.moves)) return [];

    const sideSel = document.getElementById('drill-side-select');
    const inaccCb = document.getElementById('drill-include-inacc');
    const sideFilter = sideSel ? sideSel.value : 'both';
    const includeInacc = Boolean(inaccCb && inaccCb.checked);

    const allowed = new Set(['blunder', 'mistake']);
    if (includeInacc) allowed.add('inaccuracy');

    const out = [];
    for (let i = 0; i < report.moves.length; i++) {
      const m = report.moves[i];
      if (!allowed.has(m.classification)) continue;
      if (sideFilter !== 'both' && m.color !== sideFilter) continue;
      if (!m.bestUci || m.bestUci.length < 4) continue;

      const fenBefore = report.fens && report.fens[m.ply - 1];
      if (!fenBefore) continue;

      out.push({
        ply: m.ply,
        color: m.color,
        playedSan: m.san,
        playedUci: m.uci,
        classification: m.classification,
        bestUci: m.bestUci,
        bestSan: m.bestSan || uciToSan(fenBefore, m.bestUci),
        evalBefore: m.evalBefore,
        fenBefore
      });
    }
    return out;
  }

  function refreshDrillSummary() {
    const summaryEl = document.getElementById('tr-drill-summary');
    const startBtn = document.getElementById('btn-start-drill');
    if (!summaryEl || !startBtn) return;

    const report =
      window.KiyoReview && typeof window.KiyoReview.getReport === 'function'
        ? window.KiyoReview.getReport()
        : null;

    if (!report) {
      summaryEl.textContent = 'Run "Review Game" above first to find your mistakes.';
      startBtn.disabled = true;
      return;
    }

    const candidates = collectDrillCandidates();
    if (!candidates.length) {
      summaryEl.textContent = 'No matching mistakes found in this game! Try including inaccuracies or switching sides.';
      startBtn.disabled = true;
      return;
    }

    summaryEl.textContent = `Found ${candidates.length} mistake${candidates.length === 1 ? '' : 's'} ready to drill from your reviewed game.`;
    startBtn.disabled = false;
  }

  function startMistakeDrill() {
    if (!window.KiyoBoard || typeof window.Chess !== 'function') return;
    const candidates = collectDrillCandidates();
    if (!candidates.length) return;

    stop();

    mode = 'drill';
    drillQueue = candidates;
    drillIndex = 0;
    drillSolvedCount = 0;
    drillCurrentSolved = false;
    drillVerifying = false;
    drillRequestId++;

    enterBlindMode();
    window.KiyoBoard.setPremoveEnabled(false);

    const setupEl = document.getElementById('tr-drill-setup');
    const activeEl = document.getElementById('tr-drill-active');
    if (setupEl) setupEl.hidden = true;
    if (activeEl) activeEl.hidden = false;

    loadCurrentDrillItem();
  }

  function loadCurrentDrillItem() {
    const item = drillQueue[drillIndex];
    if (!item || !window.KiyoBoard) return;

    drillCurrentSolved = false;
    drillVerifying = false;
    drillRequestId++;

    suppressPosHandler = true;
    try {
      window.KiyoBoard.loadFen(item.fenBefore);
      window.KiyoBoard.setFlipped(item.color === 'b');
      window.KiyoBoard.setHintSquare(null);
      window.KiyoBoard.setArrows([]);
      window.KiyoBoard.setInteractive(true, item.color);
    } finally {
      suppressPosHandler = false;
    }

    window.KiyoBoard.setBeforeMoveHook((attempt) => handleDrillAttempt(attempt, item));

    const moveNum = Math.ceil(item.ply / 2);
    const sideLabel = item.color === 'w' ? 'White' : 'Black';
    const clsLabel = item.classification.charAt(0).toUpperCase() + item.classification.slice(1);

    const progEl = document.getElementById('tr-drill-progress');
    const promptEl = document.getElementById('tr-drill-prompt');
    const nextBtn = document.getElementById('tr-drill-next-btn');

    if (progEl) progEl.textContent = `Mistake ${drillIndex + 1} of ${drillQueue.length} · Solved ${drillSolvedCount}`;
    if (promptEl) {
      promptEl.innerHTML =
        `Move ${moveNum} (${sideLabel}): Game move <span class="tr-bad-move rv-txt-${item.classification}">${escapeHtml(item.playedSan)}</span> was a ${escapeHtml(clsLabel)}. Find a stronger move!`;
    }
    if (nextBtn) {
      nextBtn.hidden = true;
      nextBtn.textContent = drillIndex + 1 < drillQueue.length ? 'Next Mistake ▶' : 'Finish Drill';
    }
    setDrillStatus('', 'info');
  }

  function handleDrillAttempt(attempt, item) {
    if (mode !== 'drill' || drillCurrentSolved || drillVerifying) return false;

    const attemptUci = `${attempt.from}${attempt.to}${attempt.promotion || ''}`;

    if (attemptUci === item.bestUci) {
      drillCurrentSolved = true;
      drillSolvedCount++;
      window.KiyoBoard.setHintSquare(null);
      window.KiyoBoard.setBeforeMoveHook(null);
      window.KiyoBoard.setInteractive(false, null);

      const nextBtn = document.getElementById('tr-drill-next-btn');
      if (nextBtn) nextBtn.hidden = false;
      const progEl = document.getElementById('tr-drill-progress');
      if (progEl) progEl.textContent = `Mistake ${drillIndex + 1} of ${drillQueue.length} · Solved ${drillSolvedCount}`;
      setDrillStatus(`Brilliant! ${item.bestSan} is the top engine choice.`, 'success');
      return true;
    }

    if (attemptUci === item.playedUci) {
      setDrillStatus(`${item.playedSan} was the ${item.classification} from the game — try another move!`, 'error');
      return false;
    }

    const myReqId = ++drillRequestId;
    drillVerifying = true;
    const candidateSan = uciToSan(item.fenBefore, attemptUci);
    setDrillStatus(`Checking ${candidateSan}…`, 'info');

    let fenAfterAttempt = null;
    try {
      const testG = new window.Chess(item.fenBefore);
      const res = testG.move({ from: attempt.from, to: attempt.to, promotion: attempt.promotion });
      if (!res) {
        drillVerifying = false;
        return false;
      }
      if (testG.isCheckmate()) {
        drillVerifying = false;
        acceptDrillMove(attempt, item, `${candidateSan} delivers checkmate!`);
        return false;
      }
      fenAfterAttempt = testG.fen();
    } catch (_) {
      drillVerifying = false;
      return false;
    }

    runWorkerTask(async (w) => {
      if (mode !== 'drill' || myReqId !== drillRequestId) return;
      configureWorkerStrength(w, null);
      await waitReady(w);
      if (mode !== 'drill' || myReqId !== drillRequestId) return;

      const evalRes = await searchOnWorker(w, fenAfterAttempt, 'go depth 10');
      if (!evalRes || mode !== 'drill' || myReqId !== drillRequestId) return;

      drillVerifying = false;

      const bestWhiteWin = evalToWhiteWinPct(item.evalBefore);
      const afterWhiteWin = evalToWhiteWinPct(evalRes.eval);
      const moverBefore = item.color === 'w' ? bestWhiteWin : 100 - bestWhiteWin;
      const moverAfter = item.color === 'w' ? afterWhiteWin : 100 - afterWhiteWin;
      const drop = Math.max(0, moverBefore - moverAfter);

      if (drop <= 3.8) {
        acceptDrillMove(attempt, item, `Nice! ${candidateSan} is a strong alternative (Best was ${item.bestSan}).`);
      } else {
        setDrillStatus(`${candidateSan} still gives up too much — keep looking!`, 'error');
      }
    }).catch(() => {
      drillVerifying = false;
    });

    return false;
  }

  function acceptDrillMove(attempt, item, successMsg) {
    drillCurrentSolved = true;
    drillSolvedCount++;
    window.KiyoBoard.setBeforeMoveHook(null);
    window.KiyoBoard.setHintSquare(null);

    suppressPosHandler = true;
    try {
      window.KiyoBoard.makeMove(attempt.from, attempt.to, attempt.promotion, { silentHook: true, skipAnim: false });
      window.KiyoBoard.setInteractive(false, null);
    } finally {
      suppressPosHandler = false;
    }

    const nextBtn = document.getElementById('tr-drill-next-btn');
    if (nextBtn) nextBtn.hidden = false;
    const progEl = document.getElementById('tr-drill-progress');
    if (progEl) progEl.textContent = `Mistake ${drillIndex + 1} of ${drillQueue.length} · Solved ${drillSolvedCount}`;
    setDrillStatus(successMsg, 'success');
  }

  function showDrillHint() {
    if (mode !== 'drill' || drillCurrentSolved) return;
    const item = drillQueue[drillIndex];
    if (!item || !window.KiyoBoard) return;
    const fromSq = item.bestUci.slice(0, 2);
    window.KiyoBoard.setHintSquare(fromSq);
    setDrillStatus(`Hint: Move the piece on ${fromSq.toUpperCase()}.`, 'info');
  }

  function revealDrillBest() {
    if (mode !== 'drill' || drillCurrentSolved) return;
    const item = drillQueue[drillIndex];
    if (!item || !window.KiyoBoard) return;

    drillCurrentSolved = true;
    window.KiyoBoard.setBeforeMoveHook(null);
    window.KiyoBoard.setHintSquare(null);

    const from = item.bestUci.slice(0, 2);
    const to = item.bestUci.slice(2, 4);
    const promo = item.bestUci.length >= 5 ? item.bestUci[4] : undefined;

    suppressPosHandler = true;
    try {
      window.KiyoBoard.makeMove(from, to, promo, { silentHook: true, skipAnim: false });
      window.KiyoBoard.setArrows([{ from, to, color: '#4fa63a', opacity: 0.9 }]);
      window.KiyoBoard.setInteractive(false, null);
    } finally {
      suppressPosHandler = false;
    }

    const nextBtn = document.getElementById('tr-drill-next-btn');
    if (nextBtn) nextBtn.hidden = false;
    setDrillStatus(`Best move was ${item.bestSan}.`, 'info');
  }

  function nextDrillItem() {
    if (mode !== 'drill') return;
    if (drillIndex + 1 < drillQueue.length) {
      drillIndex++;
      loadCurrentDrillItem();
    } else {
      const total = drillQueue.length;
      const solved = drillSolvedCount;
      exitDrill(`Drill complete! You solved ${solved} / ${total} mistake${total === 1 ? '' : 's'}.`, 'success');
    }
  }

  function exitDrill(finalMsg = '', type = 'info') {
    if (mode === 'drill') mode = 'idle';
    drillRequestId++;
    drillVerifying = false;
    if (activeSearchAbort) {
      try { activeSearchAbort(); } catch (_) {}
    }

    exitBlindMode();

    const setupEl = document.getElementById('tr-drill-setup');
    const activeEl = document.getElementById('tr-drill-active');
    if (setupEl) setupEl.hidden = false;
    if (activeEl) activeEl.hidden = true;

    refreshDrillSummary();
    setDrillStatus(finalMsg, type);
  }

  // ---- Stop Any Active Mode ----

  function stop() {
    if (mode === 'bot' || botActive) {
      botActive = false;
      botThinking = false;
      botRequestId++;
      lastHandledBotPly = -1;
      clearTimeout(premoveTimer);
      cancelBotThinkDelay();
      hideClocks();
      mode = 'idle';
      exitBlindMode();
      updateBotPanelUI();
      setBotStatus('', 'info');
    } else if (clocksVisible) {
      hideClocks();
    }
    if (mode === 'drill') {
      exitDrill('', 'info');
    }
  }

  // ---- Position Listener ----

  function onBoardPositionChange(payload) {
    if (suppressPosHandler) return;

    if (mode === 'bot' && botActive) {
      if (payload.reason === 'reset' || payload.reason === 'load') {
        stop();
        return;
      }

      if (payload.reason === 'navigate') {
        const atLive = payload.ply === payload.totalPlies;
        if (!atLive) {
          window.KiyoBoard.setInteractive(false, null);
          window.KiyoBoard.setPremoveEnabled(false);
          if (typeof window.KiyoBoard.setLockedBoardClickHook === 'function') {
            window.KiyoBoard.setLockedBoardClickHook(returnToLiveBotMatch);
          }
          if (typeof window.KiyoBoard.setStatusOverride === 'function') {
            window.KiyoBoard.setStatusOverride(
              `Move ${payload.ply}/${payload.totalPlies} · Back ⏭`,
              returnToLiveBotMatch
            );
          }
          setBotStatus(`Viewing move ${payload.ply} — click the board or ⏭ to return.`, 'info');
        } else {
          syncLiveBotInteractivity();
        }
        return;
      }

      if (payload.reason === 'move') {
        if (payload.totalPlies <= lastHandledBotPly) return;
        const lastMove = payload.history && payload.history[payload.totalPlies - 1];
        if (lastMove && lastMove.color !== playerColor) {
          lastHandledBotPly = payload.totalPlies;
          return;
        }
        lastHandledBotPly = payload.totalPlies;
        onPlayerMoveInBotMatch(false);
      }
      return;
    }

    if (clocksVisible && (payload.reason === 'reset' || payload.reason === 'load')) {
      hideClocks();
    }
  }

  // ---- Boot & Event Wiring ----

  function initUI() {
    injectClockUI();

    document.querySelectorAll('.tr-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.trTab;
        document.querySelectorAll('.tr-tab-btn').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        document.querySelectorAll('.tr-tab-body').forEach((body) => {
          body.hidden = body.dataset.trBody !== target;
        });
        if (target === 'drill') refreshDrillSummary();
      });
    });

    const btnStartBot = document.getElementById('btn-start-bot');
    const btnTakeback = document.getElementById('btn-bot-takeback');
    const btnHint = document.getElementById('btn-bot-hint');
    const btnResign = document.getElementById('btn-bot-resign');
    const btnReview = document.getElementById('tr-bot-review-btn');

    if (btnStartBot) btnStartBot.addEventListener('click', startBotGame);
    if (btnTakeback) btnTakeback.addEventListener('click', takebackBotMove);
    if (btnHint) btnHint.addEventListener('click', showBotHint);
    if (btnResign) btnResign.addEventListener('click', resignBotMatch);
    if (btnReview) {
      btnReview.addEventListener('click', () => {
        botFinishedGame = false;
        hideClocks();
        updateBotPanelUI();
        if (window.KiyoReview && typeof window.KiyoReview.startReview === 'function') {
          window.KiyoReview.startReview();
        }
      });
    }

    const btnStartDrill = document.getElementById('btn-start-drill');
    const btnDrillHint = document.getElementById('tr-drill-hint-btn');
    const btnDrillReveal = document.getElementById('tr-drill-reveal-btn');
    const btnDrillNext = document.getElementById('tr-drill-next-btn');
    const btnDrillExit = document.getElementById('tr-drill-exit-btn');
    const drillSideSel = document.getElementById('drill-side-select');
    const drillInaccCb = document.getElementById('drill-include-inacc');

    if (btnStartDrill) btnStartDrill.addEventListener('click', startMistakeDrill);
    if (btnDrillHint) btnDrillHint.addEventListener('click', showDrillHint);
    if (btnDrillReveal) btnDrillReveal.addEventListener('click', revealDrillBest);
    if (btnDrillNext) btnDrillNext.addEventListener('click', nextDrillItem);
    if (btnDrillExit) btnDrillExit.addEventListener('click', () => exitDrill('', 'info'));
    if (drillSideSel) drillSideSel.addEventListener('change', refreshDrillSummary);
    if (drillInaccCb) drillInaccCb.addEventListener('change', refreshDrillSummary);

    if (window.KiyoReview && typeof window.KiyoReview.onReviewComplete === 'function') {
      window.KiyoReview.onReviewComplete(() => refreshDrillSummary());
    }

    refreshDrillSummary();
    updateBotPanelUI();
  }

  function bindBoardWhenReady(attempts = 0) {
    if (window.KiyoBoard && typeof window.KiyoBoard.onPositionChange === 'function') {
      window.KiyoBoard.onPositionChange(onBoardPositionChange);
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

  window.addEventListener('beforeunload', terminateWorker);

  window.KiyoTrainer = {
    startBotGame,
    startMistakeDrill,
    stop,
    getMode: () => mode
  };
})();
