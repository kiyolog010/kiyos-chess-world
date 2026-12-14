/* ============================================================================
   Kiyo's Chess World — js/dojo.js
   Phase 7.3:
     - Mode 1: Pattern Loops (Timed repeat cycles of the same tactical set
               with live stopwatch, cycle speed history & 10-box Home sync)
     - Mode 2: Danger Sense (Fast tactical radar — judge candidate move arrows
               as Safe or Trap, then punish traps directly on the board)
   Exposes: window.KiyoDojo
   ============================================================================ */

(function () {
  'use strict';

  const STORAGE_LOOPS = 'kiyo_pattern_loops_v1';
  const STORAGE_DANGER = 'kiyo_danger_sense_v1';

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

  // ---- Shared Dojo State ----
  let activeMode = null; // null | 'loops' | 'danger'
  let savedEngineWasPaused = false;
  let savedLiveBadgesWasOn = true;
  let timerInterval = null;
  let replyTimer = null;

  // Pattern Loops State
  let loopState = {
    setSize: 10,
    cycle: 1,
    index: 0,
    solvedInCycle: 0,
    elapsedMs: 0,
    history: [] // [{ cycle, setSize, elapsedMs, acc }]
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
  }

  function saveLoopState() {
    try { localStorage.setItem(STORAGE_LOOPS, JSON.stringify(loopState)); } catch (_) {}
  }

  function saveDangerStats() {
    try { localStorage.setItem(STORAGE_DANGER, JSON.stringify(dangerStats)); } catch (_) {}
  }

  function formatDuration(ms) {
    const secs = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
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

    document.body.classList.remove('kiyo-training-blind', 'kiyo-dojo-mode');

    const panel = document.getElementById('dojo-panel');
    if (panel) panel.hidden = true;

    if (window.KiyoBoard) {
      window.KiyoBoard.setBeforeMoveHook(null);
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
        <div class="pz-puzzle-title">${item.title}</div>
        <div class="pz-meta-tag">Repeat fast to lock the motif into muscle memory.</div>
      `;
    }

    setDojoFeedback('', 'info');
    window.KiyoBoard.setBeforeMoveHook(null);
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
          <strong>${mover} considers <span class="ds-cand-move">${dangerItem.candidateSan}</span></strong>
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

    // Play the candidate move on the board so the player sees the resulting position
    window.KiyoBoard.setArrows([]);
    window.KiyoBoard.makeMove(u.slice(0, 2), u.slice(2, 4), u[4], { silentHook: true, skipAnim: false });

    const guessedRight = userSaysBlunder === dangerItem.isBlunder;

    if (dangerItem.isBlunder && guessedRight) {
      // Correct trap call -> now punish it on the board!
      dangerPhase = 'punish';
      setDojoFeedback(`Good eye! ${dangerItem.candidateSan} is a blunder — now play the refutation on the board!`, 'info');
      window.KiyoBoard.setInteractive(true, punisherColor);
      window.KiyoBoard.setBeforeMoveHook(handleDangerPunishAttempt);
      return;
    }

    // Either it was Safe, or the user missed the Trap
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

  loadStorage();

  window.KiyoDojo = {
    openPatternLoops,
    openDangerSense,
    exit,
    isActive: () => Boolean(activeMode),
    getLoopProgress: () => ({
      cycle: loopState.cycle,
      index: Math.min(loopState.setSize, loopState.index),
      setSize: loopState.setSize
    })
  };
})();
