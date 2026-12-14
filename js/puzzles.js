/* ============================================================================
   Kiyo's Chess World — js/puzzles.js
   Phase 7.2: Daily Puzzle (Live Lichess API + Offline Fallback) &
              Unlimited Multi-Move Tactical Puzzles by Motif
              (Local Puzzle Elo, Streak, Hints, Alternate-Mate Verification)
   Exposes: window.KiyoPuzzles
   ============================================================================ */

(function () {
  'use strict';

  const STORAGE_STATS = 'kiyo_puzzle_stats_v1';
  const STORAGE_DAILY = 'kiyo_daily_puzzle_v1';

  const THEMES = [
    { id: 'all',       label: 'All Themes' },
    { id: 'mate',      label: 'Mates' },
    { id: 'fork',      label: 'Forks' },
    { id: 'pin',       label: 'Pins & Skewers' },
    { id: 'sacrifice', label: 'Sacrifices' },
    { id: 'endgame',   label: 'Endgame' }
  ];

  // Curated, chess.js-verified tactical library across all 5 motifs
  const PUZZLE_BANK = [
    {
      id: 'mate-backrank-1',
      title: 'Back-Rank Strike',
      theme: 'mate',
      rating: 900,
      fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      solution: ['d1d8']
    },
    {
      id: 'mate-arabian-1',
      title: 'Arabian Mate',
      theme: 'mate',
      rating: 1000,
      fen: '6rk/2R4p/5N2/8/8/8/5PPP/6K1 w - - 0 1',
      solution: ['c7h7']
    },
    {
      id: 'fork-queen-white',
      title: 'Diagonal Queen Fork',
      theme: 'fork',
      rating: 1050,
      fen: 'r3k3/2p2p1p/6p1/8/3Q4/8/PPP2PPP/6K1 w - - 0 1',
      solution: ['d4e4', 'e8f8', 'e4a8']
    },
    {
      id: 'fork-queen-black',
      title: 'Central Queen Fork',
      theme: 'fork',
      rating: 1050,
      fen: '6k1/ppp2ppp/8/3q4/8/6P1/2P2P1P/R3K3 b - - 0 1',
      solution: ['d5e5', 'e1f1', 'e5a1']
    },
    {
      id: 'pin-bishop-skewer',
      title: 'Long-Diagonal Skewer',
      theme: 'pin',
      rating: 1050,
      fen: '7q/ppp2p1p/5k2/8/8/8/PPP2PPP/2B3K1 w - - 0 1',
      solution: ['c1b2', 'f6e6', 'b2h8']
    },
    {
      id: 'fork-knight-royal-w',
      title: 'Royal Knight Fork',
      theme: 'fork',
      rating: 1100,
      fen: '4k2r/pp4pp/4qp2/1N6/8/8/PPP2PPP/5RK1 w k - 0 1',
      solution: ['b5c7', 'e8d7', 'c7e6']
    },
    {
      id: 'fork-knight-royal-b',
      title: 'Kingside Knight Fork',
      theme: 'fork',
      rating: 1100,
      fen: '6k1/ppp2ppp/8/4n3/8/6P1/PPPQ1P1P/6K1 b - - 0 1',
      solution: ['e5f3', 'g1g2', 'f3d2']
    },
    {
      id: 'fork-knight-center',
      title: 'Jumping into f6',
      theme: 'fork',
      rating: 1120,
      fen: '4k3/pppq1p1p/6p1/8/4N3/8/PPP2PPP/6K1 w - - 0 1',
      solution: ['e4f6', 'e8d8', 'f6d7']
    },
    {
      id: 'pin-file-white',
      title: 'Absolute File Pin',
      theme: 'pin',
      rating: 1120,
      fen: '4k3/ppp1qppp/8/8/8/8/PPP2PPP/R4K2 w - - 0 1',
      solution: ['a1e1', 'e7e1', 'f1e1']
    },
    {
      id: 'pin-file-black',
      title: 'Pinning the Queen',
      theme: 'pin',
      rating: 1140,
      fen: 'r4k2/ppp2ppp/8/8/8/8/PPP1QPPP/4K3 b - - 0 1',
      solution: ['a8e8', 'e2e8', 'f8e8']
    },
    {
      id: 'pin-rook-skewer',
      title: 'Endgame Rook Skewer',
      theme: 'endgame',
      rating: 1150,
      fen: '4r3/ppp2ppp/8/4k3/8/8/PPP2PPP/R5K1 w - - 0 1',
      solution: ['a1e1', 'e5d6', 'e1e8']
    },
    {
      id: 'pin-pileup',
      title: 'Attack the Pinned Piece',
      theme: 'pin',
      rating: 1180,
      fen: '3r2k1/pppq1ppp/2p5/3n4/8/4P3/PPP2PPP/3R2K1 w - - 0 1',
      solution: ['e3e4', 'd7e7', 'e4d5']
    },
    {
      id: 'mate-backrank-black',
      title: 'Back-Rank Overload',
      theme: 'mate',
      rating: 1200,
      fen: '4r1k1/5ppp/8/8/1q6/8/3Q1PPP/4R1K1 b - - 0 1',
      solution: ['e8e1', 'd2e1', 'b4e1']
    },
    {
      id: 'mate-backrank-white',
      title: 'Deflect the Defender',
      theme: 'mate',
      rating: 1220,
      fen: '4r1k1/3q1ppp/8/1Q6/8/8/5PPP/4R1K1 w - - 0 1',
      solution: ['e1e8', 'd7e8', 'b5e8']
    },
    {
      id: 'endgame-breakthrough',
      title: '3v3 Pawn Breakthrough',
      theme: 'endgame',
      rating: 1250,
      fen: '8/5ppp/8/5PPP/8/K7/8/k7 w - - 0 1',
      solution: ['g5g6', 'h7g6', 'f5f6', 'g7f6', 'h5h6']
    },
    {
      id: 'sac-remove-defender',
      title: 'Remove the h7 Defender',
      theme: 'sacrifice',
      rating: 1250,
      fen: 'r4rk1/ppp2ppp/2n2n2/6B1/8/3Q4/PPB2PPP/5RK1 w - - 0 1',
      solution: ['g5f6', 'g7f6', 'd3h7']
    },
    {
      id: 'pin-discovered-white',
      title: 'Discovered Attack on the Queen',
      theme: 'pin',
      rating: 1280,
      fen: 'r4rk1/ppp2ppp/8/3q4/8/3B4/PPP2PPP/3Q2K1 w - - 0 1',
      solution: ['d3h7', 'g8h7', 'd1d5']
    },
    {
      id: 'pin-discovered-black',
      title: 'Bishop Check Discovery',
      theme: 'pin',
      rating: 1280,
      fen: '3q2k1/ppp2ppp/3b4/8/3Q4/8/PPP2PPP/R4RK1 b - - 0 1',
      solution: ['d6h2', 'g1h2', 'd8d4']
    },
    {
      id: 'mate-backrank-diag',
      title: 'Diagonal Back-Rank Trap',
      theme: 'mate',
      rating: 1300,
      fen: '3r2k1/5ppp/8/8/q7/8/2Q2PPP/3R2K1 b - - 0 1',
      solution: ['d8d1', 'c2d1', 'a4d1']
    },
    {
      id: 'endgame-tarrasch-skewer',
      title: 'Rook Behind the Passed Pawn',
      theme: 'endgame',
      rating: 1320,
      fen: 'r7/P4k2/8/8/8/8/5K2/7R w - - 0 1',
      solution: ['h1h8', 'a8a7', 'h8h7', 'f7e6', 'h7a7']
    },
    {
      id: 'mate-opera',
      title: 'Morphy’s Opera Mate',
      theme: 'sacrifice',
      rating: 1340,
      fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16',
      solution: ['b3b8', 'd7b8', 'd1d8']
    },
    {
      id: 'mate-anastasia',
      title: 'Anastasia’s Mate',
      theme: 'sacrifice',
      rating: 1360,
      fen: '5r1k/4Nppp/8/7Q/8/4R3/5PPP/6K1 w - - 0 1',
      solution: ['h5h7', 'h8h7', 'e3h3']
    },
    {
      id: 'endgame-deflect-blocker',
      title: 'Clear the Promotion Square',
      theme: 'endgame',
      rating: 1380,
      fen: '2q3k1/2P2pp1/7p/8/8/5Q2/5PPP/6K1 w - - 0 1',
      solution: ['f3b7', 'c8b7', 'c7c8q', 'g8h7', 'c8b7']
    },
    {
      id: 'sac-damiano',
      title: 'Damiano’s Rook Sacrifice',
      theme: 'sacrifice',
      rating: 1400,
      fen: '5rk1/5ppp/6P1/8/8/5Q2/6PP/7R w - - 0 1',
      solution: ['h1h8', 'g8h8', 'f3h3', 'h8g8', 'h3h7']
    },
    {
      id: 'sac-legal-mate',
      title: 'Légal’s Mate',
      theme: 'sacrifice',
      rating: 1420,
      fen: 'r2qkbnr/ppp2ppp/2np4/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5',
      solution: ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5']
    },
    {
      id: 'mate-smothered-white',
      title: 'Philidor’s Smothered Mate',
      theme: 'mate',
      rating: 1450,
      fen: 'r4r1k/6pp/7N/8/8/1Q6/5PPP/6K1 w - - 0 1',
      solution: ['b3g8', 'f8g8', 'h6f7']
    },
    {
      id: 'mate-smothered-black',
      title: 'Corner Smothered Mate',
      theme: 'mate',
      rating: 1450,
      fen: '6k1/5ppp/1q6/8/8/7n/6PP/R4R1K b - - 0 1',
      solution: ['b6g1', 'f1g1', 'h3f2']
    },
    {
      id: 'sac-bodens-mate',
      title: 'Boden’s Crisscross Mate',
      theme: 'sacrifice',
      rating: 1480,
      fen: '2kr4/pp1p1ppp/2p5/8/5B2/2Q5/PPP2PPP/2K2B2 w - - 0 1',
      solution: ['c3c6', 'b7c6', 'f1a6']
    },
    {
      id: 'fork-attraction-rook',
      title: 'Attraction into Royal Fork',
      theme: 'fork',
      rating: 1500,
      fen: '5rk1/2q3pp/8/6N1/8/8/6PP/5RK1 w - - 0 1',
      solution: ['f1f8', 'g8f8', 'g5e6', 'f8e7', 'e6c7']
    },
    {
      id: 'sac-reti-double-check',
      title: 'Réti’s Double-Check Mate',
      theme: 'sacrifice',
      rating: 1520,
      fen: '2b1kb1r/ppp2ppp/8/8/7Q/8/PPP2PPP/1KBR4 w - - 0 1',
      solution: ['h4d8', 'e8d8', 'c1g5', 'd8e8', 'd1d8']
    },
    {
      id: 'endgame-underpromotion',
      title: 'Knight Underpromotion Fork',
      theme: 'endgame',
      rating: 1550,
      fen: '8/3q1P1k/6pp/8/8/8/6PP/6K1 w - - 0 1',
      solution: ['f7f8n', 'h7g7', 'f8d7']
    }
  ];

  // ---- State ----
  let active = false;
  let activeKind = 'theme'; // 'daily' | 'theme'
  let selectedTheme = 'all';
  let currentPuzzle = null;
  let stepIndex = 0;
  let failedThisPuzzle = false;
  let hintUsedThisPuzzle = false;
  let puzzleCompleted = false;
  let waitingAutoReply = false;
  let replyTimer = null;
  let lastPuzzleId = null;

  let savedEngineWasPaused = false;
  let savedLiveBadgesWasOn = true;

  let stats = {
    rating: 1200,
    solved: 0,
    streak: 0,
    bestStreak: 0,
    solvedIds: [],
    dailySolvedDate: ''
  };

  // ---- Storage & Helpers ----

  function getTodayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function loadStats() {
    try {
      const raw = localStorage.getItem(STORAGE_STATS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          stats = {
            rating: Number(parsed.rating) || 1200,
            solved: Number(parsed.solved) || 0,
            streak: Number(parsed.streak) || 0,
            bestStreak: Number(parsed.bestStreak) || 0,
            solvedIds: Array.isArray(parsed.solvedIds) ? parsed.solvedIds : [],
            dailySolvedDate: String(parsed.dailySolvedDate || '')
          };
        }
      }
    } catch (_) {}
  }

  function saveStats() {
    try {
      localStorage.setItem(STORAGE_STATS, JSON.stringify(stats));
    } catch (_) {}
  }

  function isDailySolvedToday() {
    return stats.dailySolvedDate === getTodayKey();
  }

  function formatThemeLabel(themeId) {
    const hit = THEMES.find((t) => t.id === themeId);
    if (hit) return hit.label;
    return String(themeId || 'Tactics').replace(/^\w/, (c) => c.toUpperCase());
  }

  function updatePuzzleElo(puzzleRating, won) {
    const expected = 1 / (1 + Math.pow(10, (puzzleRating - stats.rating) / 400));
    const K = 28;
    const score = won ? 1 : 0;
    let delta = Math.round(K * (score - expected));
    if (won && delta < 4) delta = 4;
    if (!won && delta > -4) delta = -4;
    stats.rating = Math.max(400, Math.min(3000, stats.rating + delta));
    return delta;
  }

  function validatePuzzleObj(p) {
    if (!p || !p.fen || !Array.isArray(p.solution) || !p.solution.length) return false;
    if (typeof window.Chess !== 'function') return true;
    try {
      const g = new window.Chess(p.fen);
      for (let i = 0; i < p.solution.length; i++) {
        const u = p.solution[i];
        if (!u || u.length < 4) return false;
        const m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        if (!m) return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  // ---- Daily Puzzle Fetcher (Live Lichess API with Offline Fallback) ----

  function getOfflineDailyPuzzle() {
    const today = getTodayKey();
    let hash = 0;
    for (let i = 0; i < today.length; i++) {
      hash = (hash * 31 + today.charCodeAt(i)) >>> 0;
    }
    const base = PUZZLE_BANK[hash % PUZZLE_BANK.length];
    return {
      ...base,
      id: `daily-offline-${today}`,
      title: `Daily Puzzle · ${base.title}`,
      isDaily: true,
      source: 'Offline Daily Pack'
    };
  }

  function parseLichessDailyPayload(data, todayKey) {
    if (!data || !data.game || !data.game.pgn || !data.puzzle || !Array.isArray(data.puzzle.solution)) {
      return null;
    }
    if (typeof window.Chess !== 'function') return null;

    const solution = data.puzzle.solution;
    if (!solution.length) return null;

    const full = new window.Chess();
    try {
      full.loadPgn(data.game.pgn);
    } catch (_) {
      return null;
    }

    const hist = full.history({ verbose: true });
    const initPly = Number(data.puzzle.initialPly);
    const candidatePlies = [
      hist.length,
      initPly + 1,
      initPly
    ].filter((n, idx, arr) => Number.isFinite(n) && n >= 0 && n <= hist.length && arr.indexOf(n) === idx);

    for (let c = 0; c < candidatePlies.length; c++) {
      const targetPly = candidatePlies[c];
      const probe = new window.Chess();
      for (let i = 0; i < targetPly; i++) {
        probe.move({ from: hist[i].from, to: hist[i].to, promotion: hist[i].promotion });
      }

      const startFen = probe.fen();
      const firstUci = solution[0];
      try {
        const test = new window.Chess(startFen);
        let ok = true;
        for (let s = 0; s < solution.length; s++) {
          const u = solution[s];
          const mv = test.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
          if (!mv) {
            ok = false;
            break;
          }
        }
        if (ok) {
          let setupFen = null;
          let setupUci = null;
          if (targetPly > 0) {
            const beforeTrigger = new window.Chess();
            for (let i = 0; i < targetPly - 1; i++) {
              beforeTrigger.move({ from: hist[i].from, to: hist[i].to, promotion: hist[i].promotion });
            }
            const trigger = hist[targetPly - 1];
            setupFen = beforeTrigger.fen();
            setupUci = `${trigger.from}${trigger.to}${trigger.promotion || ''}`;
          }

          const rawTheme = Array.isArray(data.puzzle.themes) && data.puzzle.themes.length
            ? data.puzzle.themes[0]
            : 'tactics';

          return {
            id: `daily-lichess-${data.puzzle.id || todayKey}`,
            title: 'Lichess Daily Puzzle',
            theme: rawTheme,
            rating: Number(data.puzzle.rating) || 1500,
            fen: startFen,
            setupFen,
            setupUci,
            solution: solution.slice(),
            isDaily: true,
            source: 'Lichess Daily'
          };
        }
      } catch (_) {}
    }
    return null;
  }

  async function fetchDailyPuzzle() {
    const today = getTodayKey();

    try {
      const cachedRaw = localStorage.getItem(STORAGE_DAILY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && cached.date === today && cached.puzzle && validatePuzzleObj(cached.puzzle)) {
          return cached.puzzle;
        }
      }
    } catch (_) {}

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch('https://lichess.org/api/puzzle/daily', {
        headers: { Accept: 'application/json' },
        signal: controller.signal
      });
      clearTimeout(timer);

      if (resp.ok) {
        const data = await resp.json();
        const parsed = parseLichessDailyPayload(data, today);
        if (parsed) {
          try {
            localStorage.setItem(STORAGE_DAILY, JSON.stringify({ date: today, puzzle: parsed }));
          } catch (_) {}
          return parsed;
        }
      }
    } catch (_) {
      // Offline or blocked -> seamless fallback
    }

    return getOfflineDailyPuzzle();
  }

  // ---- Puzzle Selection ----

  function pickNextThemePuzzle() {
    const pool = PUZZLE_BANK.filter((p) => {
      if (selectedTheme !== 'all' && p.theme !== selectedTheme) return false;
      return validatePuzzleObj(p);
    });
    if (!pool.length) return PUZZLE_BANK[0];

    // Prefer unsolved puzzles close to the user's Puzzle Elo
    const unsolved = pool.filter((p) => !stats.solvedIds.includes(p.id) && p.id !== lastPuzzleId);
    const candidates = unsolved.length ? unsolved : pool.filter((p) => p.id !== lastPuzzleId);
    const finalPool = candidates.length ? candidates : pool;

    finalPool.sort((a, b) => {
      const da = Math.abs(a.rating - stats.rating) + Math.random() * 180;
      const db = Math.abs(b.rating - stats.rating) + Math.random() * 180;
      return da - db;
    });

    return { ...finalPool[0], isDaily: false, source: 'Kiyo Tactical Pack' };
  }

  // ---- Puzzle Panel Construction (Injected into .side-panel) ----

  function ensurePuzzlePanel() {
    let panel = document.getElementById('puzzle-panel');
    if (panel) return panel;

    const sidePanel = document.querySelector('.side-panel');
    if (!sidePanel) return null;

    panel = document.createElement('div');
    panel.id = 'puzzle-panel';
    panel.className = 'card puzzle-card';
    panel.hidden = true;

    const pillsHtml = THEMES.map(
      (t) => `<button type="button" class="pz-theme-pill${t.id === selectedTheme ? ' is-active' : ''}" data-pz-theme="${t.id}">${t.label}</button>`
    ).join('');

    panel.innerHTML = `
      <div class="pz-header">
        <div class="pz-title-group">
          <span class="pz-badge" id="pz-mode-badge">PUZZLES</span>
          <h2 id="pz-heading">Tactical Puzzles</h2>
        </div>
        <button type="button" id="pz-exit-btn" class="btn-tiny" title="Exit to Analysis Board">Exit</button>
      </div>

      <div class="pz-stats-bar">
        <div class="pz-stat">
          <span class="pz-stat-label">Puzzle Elo</span>
          <span class="pz-stat-val" id="pz-elo-val">1200</span>
        </div>
        <div class="pz-stat">
          <span class="pz-stat-label">Streak</span>
          <span class="pz-stat-val" id="pz-streak-val">0</span>
        </div>
        <div class="pz-stat">
          <span class="pz-stat-label">Solved</span>
          <span class="pz-stat-val" id="pz-solved-val">0</span>
        </div>
      </div>

      <div id="pz-theme-bar" class="pz-theme-bar">
        ${pillsHtml}
      </div>

      <div class="pz-mission-box" id="pz-mission-box">
        <div class="pz-mission-top">
          <span class="pz-turn-dot" id="pz-turn-dot"></span>
          <strong id="pz-turn-text">White to move</strong>
          <span class="pz-rating-pill" id="pz-rating-pill">1200</span>
        </div>
        <div class="pz-puzzle-title" id="pz-puzzle-title">Loading puzzle…</div>
        <div class="pz-meta-row">
          <span id="pz-theme-tag" class="pz-meta-tag">Tactics</span>
          <span id="pz-steps-tag" class="pz-meta-tag">Find the best move</span>
        </div>
      </div>

      <div id="pz-feedback" class="kiyo-import-status" hidden></div>

      <div class="pz-actions-row">
        <button type="button" id="pz-hint-btn" class="btn-tiny">💡 Hint</button>
        <button type="button" id="pz-solution-btn" class="btn-tiny">Show Move</button>
        <button type="button" id="pz-retry-btn" class="btn-tiny" hidden>↻ Retry</button>
        <button type="button" id="pz-analyze-btn" class="btn-tiny" hidden>🔍 Analyze</button>
      </div>

      <div class="pz-footer-cta">
        <button type="button" id="pz-next-btn" class="rv-btn-primary pz-next-btn">Next Puzzle ▶</button>
        <button type="button" id="pz-switch-mode-btn" class="btn-tiny pz-switch-btn">Daily Puzzle</button>
      </div>
    `;

    sidePanel.prepend(panel);
    wirePuzzleEvents(panel);
    return panel;
  }

  function wirePuzzleEvents(panel) {
    panel.querySelectorAll('.pz-theme-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedTheme = btn.dataset.pzTheme || 'all';
        activeKind = 'theme';
        syncThemePills();
        loadPuzzle(pickNextThemePuzzle());
      });
    });

    const exitBtn = document.getElementById('pz-exit-btn');
    const hintBtn = document.getElementById('pz-hint-btn');
    const solBtn = document.getElementById('pz-solution-btn');
    const retryBtn = document.getElementById('pz-retry-btn');
    const analyzeBtn = document.getElementById('pz-analyze-btn');
    const nextBtn = document.getElementById('pz-next-btn');
    const switchBtn = document.getElementById('pz-switch-mode-btn');

    if (exitBtn) exitBtn.addEventListener('click', () => exit(false));
    if (hintBtn) hintBtn.addEventListener('click', showHint);
    if (solBtn) solBtn.addEventListener('click', revealNextMove);
    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        if (currentPuzzle) loadPuzzle(currentPuzzle);
      });
    }
    if (analyzeBtn) {
      analyzeBtn.addEventListener('click', () => {
        exit(true); // Keep current board position and unlock Stockfish!
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        activeKind = 'theme';
        syncThemePills();
        loadPuzzle(pickNextThemePuzzle());
      });
    }
    if (switchBtn) {
      switchBtn.addEventListener('click', () => {
        if (activeKind === 'daily') {
          openHub();
        } else {
          openDaily();
        }
      });
    }
  }

  function syncThemePills() {
    document.querySelectorAll('.pz-theme-pill').forEach((b) => {
      b.classList.toggle('is-active', activeKind === 'theme' && b.dataset.pzTheme === selectedTheme);
    });
    const switchBtn = document.getElementById('pz-switch-mode-btn');
    if (switchBtn) {
      switchBtn.textContent = activeKind === 'daily' ? 'Unlimited Puzzles' : '⭐ Daily Puzzle';
    }
    const badge = document.getElementById('pz-mode-badge');
    const heading = document.getElementById('pz-heading');
    if (badge) badge.textContent = activeKind === 'daily' ? 'DAILY' : 'PUZZLES';
    if (heading) heading.textContent = activeKind === 'daily' ? 'Daily Puzzle' : 'Tactical Puzzles';
  }

  function renderStats() {
    const eloEl = document.getElementById('pz-elo-val');
    const streakEl = document.getElementById('pz-streak-val');
    const solvedEl = document.getElementById('pz-solved-val');

    if (eloEl) eloEl.textContent = String(stats.rating);
    if (streakEl) streakEl.textContent = String(stats.streak);
    if (solvedEl) solvedEl.textContent = String(stats.solved);
  }

  function setFeedback(msg, type = 'info') {
    const el = document.getElementById('pz-feedback');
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

  function updateActionButtons() {
    const hintBtn = document.getElementById('pz-hint-btn');
    const solBtn = document.getElementById('pz-solution-btn');
    const retryBtn = document.getElementById('pz-retry-btn');
    const analyzeBtn = document.getElementById('pz-analyze-btn');

    if (hintBtn) hintBtn.hidden = puzzleCompleted;
    if (solBtn) solBtn.hidden = puzzleCompleted;
    if (retryBtn) retryBtn.hidden = !puzzleCompleted && !failedThisPuzzle;
    if (analyzeBtn) analyzeBtn.hidden = !puzzleCompleted;
  }

  // ---- Blind Mode Enter / Exit ----

  function enterPuzzleModeUI() {
    // Stop any running bot match or mistake drill first
    if (window.KiyoTrainer && typeof window.KiyoTrainer.getMode === 'function') {
      if (window.KiyoTrainer.getMode() !== 'idle') {
        window.KiyoTrainer.stop();
      }
    }

    if (!active) {
      savedEngineWasPaused =
        window.KiyoEngine && typeof window.KiyoEngine.isPaused === 'function'
          ? window.KiyoEngine.isPaused()
          : false;
      savedLiveBadgesWasOn =
        window.KiyoReview && typeof window.KiyoReview.isLiveEnabled === 'function'
          ? window.KiyoReview.isLiveEnabled()
          : true;
    }

    active = true;
    document.body.classList.add('kiyo-training-blind', 'kiyo-puzzle-mode');

    if (window.KiyoEngine && typeof window.KiyoEngine.pause === 'function') {
      window.KiyoEngine.pause();
    }
    if (window.KiyoReview && typeof window.KiyoReview.setLiveEnabled === 'function') {
      window.KiyoReview.setLiveEnabled(false);
    }

    const panel = ensurePuzzlePanel();
    if (panel) panel.hidden = false;

    if (window.KiyoDashboard && typeof window.KiyoDashboard.openView === 'function') {
      window.KiyoDashboard.openView('board', { keepPuzzleMode: true });
    }
  }

  function exit(keepPosition = false) {
    if (!active) return;
    active = false;
    waitingAutoReply = false;
    clearTimeout(replyTimer);

    document.body.classList.remove('kiyo-training-blind', 'kiyo-puzzle-mode');

    const panel = document.getElementById('puzzle-panel');
    if (panel) panel.hidden = true;

    if (window.KiyoBoard) {
      window.KiyoBoard.setBeforeMoveHook(null);
      window.KiyoBoard.setHintSquare(null);
      window.KiyoBoard.setArrows([]);
      window.KiyoBoard.setPremoveEnabled(false);
      window.KiyoBoard.setInteractive(true, null);
      if (!keepPosition) {
        // Leave board cleanly interactive as-is
      }
    }

    if (window.KiyoEngine && typeof window.KiyoEngine.resume === 'function' && !savedEngineWasPaused) {
      window.KiyoEngine.resume();
    }
    if (window.KiyoReview && typeof window.KiyoReview.setLiveEnabled === 'function' && savedLiveBadgesWasOn) {
      window.KiyoReview.setLiveEnabled(true);
    }
  }

  // ---- Loading & Playing a Puzzle ----

  function loadPuzzle(puzzle) {
    if (!puzzle || !window.KiyoBoard) return;
    clearTimeout(replyTimer);

    currentPuzzle = puzzle;
    lastPuzzleId = puzzle.id;
    stepIndex = 0;
    failedThisPuzzle = false;
    hintUsedThisPuzzle = false;
    puzzleCompleted = false;
    waitingAutoReply = false;

    const solverColor = (puzzle.fen.split(/\s+/)[1] || 'w') === 'b' ? 'b' : 'w';
    const playerMovesTotal = Math.ceil(puzzle.solution.length / 2);

    // Update mission card
    const dot = document.getElementById('pz-turn-dot');
    const turnTxt = document.getElementById('pz-turn-text');
    const ratingPill = document.getElementById('pz-rating-pill');
    const titleEl = document.getElementById('pz-puzzle-title');
    const themeTag = document.getElementById('pz-theme-tag');
    const stepsTag = document.getElementById('pz-steps-tag');

    if (dot) dot.className = `kiyo-color-dot ${solverColor === 'w' ? 'kiyo-dot-white' : 'kiyo-dot-black'}`;
    if (turnTxt) turnTxt.textContent = solverColor === 'w' ? 'White to move' : 'Black to move';
    if (ratingPill) ratingPill.textContent = String(puzzle.rating || 1200);
    if (titleEl) titleEl.textContent = puzzle.title || 'Find the Winning Tactic';
    if (themeTag) themeTag.textContent = formatThemeLabel(puzzle.theme);
    if (stepsTag) {
      stepsTag.textContent = playerMovesTotal === 1
        ? '1 winning move'
        : `${playerMovesTotal} moves to solve`;
    }

    renderStats();
    syncThemePills();
    updateActionButtons();
    setFeedback('', 'info');

    // Load position onto board (with animated opponent setup move if available from Lichess Daily)
    window.KiyoBoard.setBeforeMoveHook(null);
    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setArrows([]);
    window.KiyoBoard.setFlipped(solverColor === 'b');

    if (puzzle.setupFen && puzzle.setupUci && puzzle.setupUci.length >= 4) {
      window.KiyoBoard.loadFen(puzzle.setupFen);
      window.KiyoBoard.setInteractive(false, null);
      waitingAutoReply = true;
      replyTimer = setTimeout(() => {
        if (!active || currentPuzzle !== puzzle) return;
        waitingAutoReply = false;
        const u = puzzle.setupUci;
        window.KiyoBoard.makeMove(u.slice(0, 2), u.slice(2, 4), u[4], {
          silentHook: true,
          skipAnim: false
        });
        armBoardForSolver(solverColor);
      }, 280);
    } else {
      window.KiyoBoard.loadFen(puzzle.fen);
      armBoardForSolver(solverColor);
    }
  }

  function armBoardForSolver(solverColor) {
    if (!window.KiyoBoard) return;
    window.KiyoBoard.setInteractive(true, solverColor);
    window.KiyoBoard.setBeforeMoveHook(handleSolverAttempt);
  }

  function handleSolverAttempt(attempt) {
    if (!active || !currentPuzzle || puzzleCompleted || waitingAutoReply) return false;

    const expectedUci = currentPuzzle.solution[stepIndex];
    if (!expectedUci) return false;

    const attemptUci = `${attempt.from}${attempt.to}${attempt.promotion || ''}`;
    const isExactMatch = attemptUci === expectedUci;

    // Also allow any immediate alternate checkmate on the solver's move!
    let isAltMate = false;
    if (!isExactMatch && typeof window.Chess === 'function') {
      try {
        const probe = new window.Chess(attempt.fenBefore);
        const mv = probe.move({ from: attempt.from, to: attempt.to, promotion: attempt.promotion });
        if (mv && probe.isCheckmate()) {
          isAltMate = true;
        }
      } catch (_) {}
    }

    if (!isExactMatch && !isAltMate) {
      if (!failedThisPuzzle) {
        failedThisPuzzle = true;
        const delta = updatePuzzleElo(currentPuzzle.rating || 1200, false);
        stats.streak = 0;
        saveStats();
        renderStats();
        updateActionButtons();
        setFeedback(`Not quite (${delta} Elo) — try another move or tap Hint.`, 'error');
      } else {
        setFeedback('Not the winning move — keep looking!', 'error');
      }
      if (window.KiyoSound) window.KiyoSound.play('check');
      return false;
    }

    // Correct move!
    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setArrows([]);

    if (isAltMate || stepIndex + 1 >= currentPuzzle.solution.length) {
      finishPuzzleSolved();
      return true;
    }

    // Multi-move puzzle: advance and schedule opponent's automatic reply
    stepIndex++;
    const replyUci = currentPuzzle.solution[stepIndex];
    const remaining = Math.ceil((currentPuzzle.solution.length - stepIndex - 1) / 2);

    waitingAutoReply = true;
    window.KiyoBoard.setInteractive(false, null);
    setFeedback(`Good move! Keep going (${remaining} move${remaining === 1 ? '' : 's'} left)…`, 'success');

    replyTimer = setTimeout(() => {
      if (!active || !currentPuzzle) return;
      waitingAutoReply = false;
      if (replyUci && replyUci.length >= 4) {
        window.KiyoBoard.makeMove(replyUci.slice(0, 2), replyUci.slice(2, 4), replyUci[4], {
          silentHook: true,
          skipAnim: false
        });
      }
      stepIndex++;
      if (stepIndex >= currentPuzzle.solution.length) {
        finishPuzzleSolved();
      } else {
        const solverColor = (currentPuzzle.fen.split(/\s+/)[1] || 'w') === 'b' ? 'b' : 'w';
        window.KiyoBoard.setInteractive(true, solverColor);
      }
    }, 340);

    return true;
  }

  function finishPuzzleSolved() {
    puzzleCompleted = true;
    waitingAutoReply = false;
    window.KiyoBoard.setBeforeMoveHook(null);
    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setInteractive(false, null);

    let msg = 'Puzzle solved!';

    if (!failedThisPuzzle && !hintUsedThisPuzzle) {
      const delta = updatePuzzleElo(currentPuzzle.rating || 1200, true);
      stats.solved++;
      stats.streak++;
      if (stats.streak > stats.bestStreak) stats.bestStreak = stats.streak;
      if (currentPuzzle.id && !stats.solvedIds.includes(currentPuzzle.id)) {
        stats.solvedIds.push(currentPuzzle.id);
      }
      msg = `Solved cleanly! +${delta} Elo · Streak ${stats.streak}`;
    } else {
      stats.solved++;
      if (currentPuzzle.id && !stats.solvedIds.includes(currentPuzzle.id)) {
        stats.solvedIds.push(currentPuzzle.id);
      }
      msg = 'Puzzle solved! Try the next one without hints for Elo gain.';
    }

    if (currentPuzzle.isDaily || activeKind === 'daily') {
      stats.dailySolvedDate = getTodayKey();
    }

    saveStats();
    renderStats();
    updateActionButtons();
    setFeedback(msg, 'success');

    // Report to Dashboard for Daily Plan pip, Week tracker & Day Streak!
    if (window.KiyoDashboard && typeof window.KiyoDashboard.recordActivity === 'function') {
      window.KiyoDashboard.recordActivity(
        currentPuzzle.isDaily || activeKind === 'daily' ? 'daily-puzzle' : 'puzzles'
      );
    }
  }

  function showHint() {
    if (!active || !currentPuzzle || puzzleCompleted || waitingAutoReply) return;
    const expected = currentPuzzle.solution[stepIndex];
    if (!expected || expected.length < 4) return;

    hintUsedThisPuzzle = true;
    const fromSq = expected.slice(0, 2);
    window.KiyoBoard.setHintSquare(fromSq);
    setFeedback(`Hint: Look at the piece on ${fromSq.toUpperCase()}.`, 'info');
  }

  function revealNextMove() {
    if (!active || !currentPuzzle || puzzleCompleted || waitingAutoReply) return;
    const expected = currentPuzzle.solution[stepIndex];
    if (!expected || expected.length < 4) return;

    if (!failedThisPuzzle) {
      failedThisPuzzle = true;
      stats.streak = 0;
      saveStats();
      renderStats();
    }

    const from = expected.slice(0, 2);
    const to = expected.slice(2, 4);
    const promo = expected[4];

    window.KiyoBoard.setHintSquare(null);
    window.KiyoBoard.setBeforeMoveHook(null);
    window.KiyoBoard.makeMove(from, to, promo, { silentHook: true, skipAnim: false });
    window.KiyoBoard.setArrows([{ from, to, color: '#4fa63a', opacity: 0.92 }]);

    if (stepIndex + 1 >= currentPuzzle.solution.length) {
      puzzleCompleted = true;
      window.KiyoBoard.setInteractive(false, null);
      updateActionButtons();
      setFeedback('Solution shown — tap Retry or move to the next puzzle.', 'info');
      return;
    }

    stepIndex++;
    const replyUci = currentPuzzle.solution[stepIndex];
    waitingAutoReply = true;
    window.KiyoBoard.setInteractive(false, null);

    replyTimer = setTimeout(() => {
      if (!active || !currentPuzzle) return;
      waitingAutoReply = false;
      if (replyUci && replyUci.length >= 4) {
        window.KiyoBoard.makeMove(replyUci.slice(0, 2), replyUci.slice(2, 4), replyUci[4], {
          silentHook: true,
          skipAnim: false
        });
      }
      stepIndex++;
      if (stepIndex >= currentPuzzle.solution.length) {
        puzzleCompleted = true;
        updateActionButtons();
        setFeedback('Solution complete — tap Retry or Next Puzzle.', 'info');
      } else {
        const solverColor = (currentPuzzle.fen.split(/\s+/)[1] || 'w') === 'b' ? 'b' : 'w';
        armBoardForSolver(solverColor);
        setFeedback('Keep going — find the follow-up move!', 'info');
      }
    }, 380);
  }

  // ---- Public Entry Points ----

  async function openDaily() {
    loadStats();
    activeKind = 'daily';
    enterPuzzleModeUI();
    syncThemePills();
    renderStats();
    setFeedback('Loading today’s puzzle…', 'info');

    const daily = await fetchDailyPuzzle();
    if (!active || activeKind !== 'daily') return;
    loadPuzzle(daily);
  }

  function openHub(themeId) {
    loadStats();
    activeKind = 'theme';
    if (themeId && THEMES.some((t) => t.id === themeId)) {
      selectedTheme = themeId;
    }
    enterPuzzleModeUI();
    syncThemePills();
    loadPuzzle(pickNextThemePuzzle());
  }

  loadStats();

  window.KiyoPuzzles = {
    openDaily,
    openHub,
    exit,
    isActive: () => active,
    isDailySolvedToday,
    getStats: () => ({ ...stats }),
    getBankSize: () => PUZZLE_BANK.length
  };
})();
