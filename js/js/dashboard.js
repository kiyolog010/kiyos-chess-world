/* ============================================================================
   Kiyo's Chess World — js/dashboard.js
   Phase 7.1: App Shell, Collapsible Sidebar, Mobile Bottom Nav, Home Dashboard,
              Streak & Weekly Pip Tracker, and 3-Way Theme Engine
              (Soft Beige / Cozy Dark Espresso / Minecraft Craft Mode)
   Exposes: window.KiyoDashboard
   ============================================================================ */

(function () {
  'use strict';

  const STORAGE_THEME = 'kiyo-theme';
  const STORAGE_SIDEBAR = 'kiyo_sidebar_expanded';
  const STORAGE_ACTIVITY = 'kiyo_activity_v1';
  const STORAGE_LAST_STD_BOARD = 'kiyo_last_std_board';

  const UI_THEMES = ['beige', 'dark', 'minecraft'];
  const MC_BOARDS = ['oak', 'deepslate', 'obsidian'];
  const WEEK_DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

  // Upcoming module info cards for Phases 7.2 – 7.6
  const UPCOMING_META = {
    puzzles: {
      phase: 'Phase 7.2',
      title: 'Unlimited Tactical Puzzles',
      icon: '🧩',
      desc: 'Filter multi-move tactics by motif (Forks, Pins, Deflections, Back-Rank & Sacrifices) with local Puzzle Elo, streak tracking, and Stockfish alternate-mate verification — zero daily limits.'
    },
    'daily-puzzle': {
      phase: 'Phase 7.2',
      title: 'Daily Puzzle',
      icon: '⭐',
      desc: 'A fresh daily tactical challenge pulled live (with an automatic offline backup pack) that fills your Daily Plan pip and builds your streak.'
    },
    woodpecker: {
      phase: 'Phase 7.3',
      title: 'Woodpecker Trainer',
      icon: '🪵',
      desc: 'Build lightning-fast pattern recognition by repeating curated sets of 20–100 tactical puzzles across timed cycles and watching your solve speed jump.'
    },
    'blunder-shield': {
      phase: 'Phase 7.3',
      title: 'Blunder Shield',
      icon: '🛡️',
      desc: 'Fast tactical radar: judge sharp candidate moves as Safe or Blunder — and punish the blunders directly on the board.'
    },
    conversion: {
      phase: 'Phase 7.4',
      title: 'Conversion Trainer',
      icon: '👑',
      desc: 'Start from practical winning positions (+3.0 to +6.5) against Stockfish and practice converting cleanly without throwing away your advantage.'
    },
    opening: {
      phase: 'Phase 7.5',
      title: 'Opening Repertoire Trainer',
      icon: '📖',
      desc: 'Save your favorite White and Black lines from the Analysis Board or our local ECO book, then drill them from memory with spaced repetition.'
    },
    endgame: {
      phase: 'Phase 7.4',
      title: 'Endgame Trainer',
      icon: '♜',
      desc: 'Master essential theoretical endgames (Opposition, Lucena, Philidor, Queen vs Rook, Minor Piece Mates) against optimal Stockfish defense.'
    },
    elo: {
      phase: 'Phase 7.6',
      title: 'Elo & Performance Calculator',
      icon: '🧮',
      desc: 'Calculate FIDE & online Elo rating changes (K = 10 / 20 / 40), expected win probability, and Tournament Performance Rating (TPR).'
    },
    pieces: {
      phase: 'Phase 7.6',
      title: 'Chess Pieces & Visual Studio',
      icon: '♞',
      desc: 'Swap between custom SVG piece packs — Classic Staunton, Modern Neo, Bold Alpha, and a Pixel Voxel pack built for Craft Mode.'
    },
    clock: {
      phase: 'Phase 7.6',
      title: 'Over-the-Board Chess Clock',
      icon: '⏱️',
      desc: 'Full-screen two-player OTB chess clock with huge touch zones, Space/Enter keyboard support, Fischer increment, delay, and wooden click acoustics.'
    }
  };

  // ---- State ----
  let currentView = 'home'; // 'home' | 'board' | 'insights'
  let currentHomeTab = 'plan'; // 'plan' | 'games'
  let openFlyout = null; // null | 'train' | 'tools'
  let mobileTab = 'engine'; // 'engine' | 'moves' | 'review' | 'play'
  let uiTheme = 'dark';
  let activityData = { days: {}, totalSessions: 0 };

  // ---- Pixel SVGs for Minecraft Mode ----

  function getGoldenAppleSvg(enchanted = false) {
    return `
      <svg class="mc-apple-svg${enchanted ? ' is-enchanted' : ''}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <rect x="8" y="1" width="2" height="2" fill="#6b4423"/>
        <rect x="6" y="2" width="2" height="1" fill="#4fa63a"/>
        <rect x="4" y="4" width="8" height="1" fill="#b88412"/>
        <rect x="3" y="5" width="10" height="6" fill="#f5c542"/>
        <rect x="4" y="11" width="8" height="2" fill="#e0a619"/>
        <rect x="5" y="13" width="6" height="1" fill="#b88412"/>
        <rect x="2" y="6" width="1" height="4" fill="#b88412"/>
        <rect x="13" y="6" width="1" height="4" fill="#b88412"/>
        <rect x="4" y="6" width="2" height="2" fill="#fff6b8"/>
        <rect x="5" y="5" width="2" height="1" fill="#fff6b8"/>
        <rect x="10" y="9" width="2" height="2" fill="#d49312"/>
      </svg>`;
  }

  function getFlameSvg() {
    return `
      <svg class="streak-flame-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 2c.6 3.2 4 5.4 4 9.2a4 4 0 1 1-8 0c0-1.6.7-3.1 1.7-4.4-.2 1.3.5 2.4 1.3 2.9-.5-2.5.1-5.4 1-7.7z" fill="currentColor"/>
      </svg>`;
  }

  // ---- Date & Activity Storage ----

  function getDateKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function loadActivity() {
    try {
      const raw = localStorage.getItem(STORAGE_ACTIVITY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.days) {
          activityData = {
            days: parsed.days,
            totalSessions: Number(parsed.totalSessions) || 0
          };
          return;
        }
      }
    } catch (_) {}
    activityData = { days: {}, totalSessions: 0 };
  }

  function saveActivity() {
    try {
      localStorage.setItem(STORAGE_ACTIVITY, JSON.stringify(activityData));
    } catch (_) {}
  }

  function getTodayTags() {
    const key = getDateKey();
    const list = activityData.days[key];
    return Array.isArray(list) ? list : [];
  }

  function recordActivity(tag) {
    if (!tag) return;
    const key = getDateKey();
    if (!Array.isArray(activityData.days[key])) {
      activityData.days[key] = [];
    }
    if (!activityData.days[key].includes(tag)) {
      activityData.days[key].push(tag);
    }
    activityData.totalSessions = (activityData.totalSessions || 0) + 1;
    saveActivity();
    renderHomeDashboard();
    renderInsightsView();
  }

  function computeStreakDays() {
    let streak = 0;
    const cursor = new Date();
    cursor.setHours(12, 0, 0, 0);

    // If today has activity, count from today; otherwise check if yesterday keeps streak alive
    const todayCount = getTodayTags().length;
    if (todayCount === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }

    while (streak < 365) {
      const k = getDateKey(cursor);
      const list = activityData.days[k];
      if (Array.isArray(list) && list.length > 0) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }

  function getCurrentWeekDates() {
    const now = new Date();
    now.setHours(12, 0, 0, 0);
    const jsDay = now.getDay(); // 0 = Sun, 1 = Mon...
    const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
    const monday = new Date(now);
    monday.setDate(now.getDate() + mondayOffset);

    const todayKey = getDateKey(now);
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const key = getDateKey(d);
      const tags = Array.isArray(activityData.days[key]) ? activityData.days[key] : [];
      out.push({
        label: WEEK_DAYS[i],
        key,
        isToday: key === todayKey,
        pips: Math.min(3, tags.length)
      });
    }
    return out;
  }

  // ---- 3-Way UI Theme Manager (Soft Beige / Cozy Dark / Minecraft) ----

  function applyUiTheme(nextTheme, autoSwapBoard = false) {
    const safe = UI_THEMES.includes(nextTheme) ? nextTheme : 'beige';
    const prevTheme = uiTheme;
    uiTheme = safe;

    document.body.classList.toggle('theme-dark', safe === 'dark');
    document.body.classList.toggle('theme-minecraft', safe === 'minecraft');

    try {
      localStorage.setItem(STORAGE_THEME, safe);
    } catch (_) {}

    // Optionally swap to a matching Minecraft block board (and restore standard board when leaving)
    const boardSel = document.getElementById('board-theme');
    if (autoSwapBoard && boardSel) {
      if (safe === 'minecraft' && !MC_BOARDS.includes(boardSel.value)) {
        try { localStorage.setItem(STORAGE_LAST_STD_BOARD, boardSel.value); } catch (_) {}
        boardSel.value = 'deepslate';
        boardSel.dispatchEvent(new Event('change'));
      } else if (prevTheme === 'minecraft' && safe !== 'minecraft' && MC_BOARDS.includes(boardSel.value)) {
        let restoreBoard = 'wood';
        try { restoreBoard = localStorage.getItem(STORAGE_LAST_STD_BOARD) || 'wood'; } catch (_) {}
        boardSel.value = restoreBoard;
        boardSel.dispatchEvent(new Event('change'));
      }
    }

    syncThemeButtons();
    renderStreakCard();
  }

  function cycleUiTheme() {
    const idx = UI_THEMES.indexOf(uiTheme);
    const next = UI_THEMES[(idx + 1) % UI_THEMES.length];
    applyUiTheme(next, true);
  }

  function syncThemeButtons() {
    const labelMap = {
      beige: '☀ Soft Beige',
      dark: '☕ Cozy Dark',
      minecraft: '⛏ Minecraft'
    };
    const shortMap = {
      beige: 'Beige',
      dark: 'Dark',
      minecraft: 'Craft'
    };

    const topBtn = document.getElementById('btn-appearance');
    if (topBtn) topBtn.textContent = labelMap[uiTheme];

    const sideLabel = document.getElementById('sb-theme-label');
    if (sideLabel) sideLabel.textContent = labelMap[uiTheme];

    const mobLabel = document.getElementById('mob-theme-label');
    if (mobLabel) mobLabel.textContent = shortMap[uiTheme];

    document.querySelectorAll('[data-pick-theme]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.pickTheme === uiTheme);
    });
  }

  // ---- View & Flyout Navigation ----

  function closeAllFlyouts() {
    openFlyout = null;
    document.querySelectorAll('.app-flyout').forEach((el) => {
      el.hidden = true;
      el.classList.remove('is-open');
    });
    const scrim = document.getElementById('flyout-scrim');
    if (scrim) scrim.hidden = true;

    document.querySelectorAll('.sb-item[data-flyout], .mob-nav-btn[data-flyout]').forEach((btn) => {
      btn.classList.remove('is-flyout-open');
      btn.setAttribute('aria-expanded', 'false');
    });
  }

  function toggleFlyout(name) {
    if (openFlyout === name) {
      closeAllFlyouts();
      return;
    }
    closeAllFlyouts();
    const target = document.getElementById(`flyout-${name}`);
    if (!target) return;

    openFlyout = name;
    target.hidden = false;
    requestAnimationFrame(() => target.classList.add('is-open'));

    const scrim = document.getElementById('flyout-scrim');
    if (scrim) scrim.hidden = false;

    document.querySelectorAll(`[data-flyout="${name}"]`).forEach((btn) => {
      btn.classList.add('is-flyout-open');
      btn.setAttribute('aria-expanded', 'true');
    });
  }

  function openView(viewName) {
    closeAllFlyouts();
    currentView = viewName;

    const homeView = document.getElementById('home-view');
    const boardView = document.getElementById('board-view');
    const insightsView = document.getElementById('insights-view');

    if (homeView) homeView.hidden = viewName !== 'home';
    if (boardView) boardView.hidden = viewName !== 'board';
    if (insightsView) insightsView.hidden = viewName !== 'insights';

    // Update active state on sidebar & mobile bottom nav
    document.querySelectorAll('.sb-item[data-view], .mob-nav-btn[data-view]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.view === viewName);
    });

    if (viewName === 'home') {
      renderHomeDashboard();
    } else if (viewName === 'insights') {
      renderInsightsView();
    } else if (viewName === 'board') {
      if (window.KiyoEngine && typeof window.KiyoEngine.syncFlip === 'function') {
        window.KiyoEngine.syncFlip();
      }
      window.dispatchEvent(new Event('resize'));
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function setMobileBoardTab(tabName) {
    mobileTab = tabName;
    const ws = document.querySelector('.workspace');
    if (ws) ws.dataset.mobileTab = tabName;

    document.querySelectorAll('.mob-panel-tab').forEach((btn) => {
      const active = btn.dataset.mobTab === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function pulsePanel(el) {
    if (!el) return;
    el.classList.remove('kiyo-panel-pulse');
    void el.offsetWidth;
    el.classList.add('kiyo-panel-pulse');
    if (window.innerWidth > 820) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function switchTrainerSubtab(tab) {
    const btn = document.querySelector(`.tr-tab-btn[data-tr-tab="${tab}"]`);
    if (btn) btn.click();
  }

  function openComingSoonModal(featureKey) {
    const info = UPCOMING_META[featureKey];
    if (!info) return;

    const modal = document.getElementById('upcoming-modal');
    if (!modal) return;

    const badge = document.getElementById('up-phase-badge');
    const icon = document.getElementById('up-icon');
    const title = document.getElementById('up-title');
    const desc = document.getElementById('up-desc');

    if (badge) badge.textContent = `Coming in ${info.phase}`;
    if (icon) icon.textContent = info.icon;
    if (title) title.textContent = info.title;
    if (desc) desc.textContent = info.desc;

    modal.hidden = false;
    modal.classList.add('is-open');
    document.body.classList.add('kiyo-modal-open');
  }

  function closeComingSoonModal() {
    const modal = document.getElementById('upcoming-modal');
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.hidden = true;
    document.body.classList.remove('kiyo-modal-open');
  }

  function openSettingsModal() {
    closeAllFlyouts();
    const modal = document.getElementById('settings-modal');
    if (!modal) return;

    const mainBoardSel = document.getElementById('board-theme');
    const settingsBoardSel = document.getElementById('settings-board-select');
    if (mainBoardSel && settingsBoardSel) {
      settingsBoardSel.value = mainBoardSel.value;
    }

    const soundCheck = document.getElementById('settings-sound-toggle');
    if (soundCheck && window.KiyoSound) {
      soundCheck.checked = window.KiyoSound.isEnabled();
    }

    syncThemeButtons();
    modal.hidden = false;
    modal.classList.add('is-open');
    document.body.classList.add('kiyo-modal-open');
  }

  function closeSettingsModal() {
    const modal = document.getElementById('settings-modal');
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.hidden = true;
    document.body.classList.remove('kiyo-modal-open');
  }

  function handleAction(action) {
    closeAllFlyouts();

    switch (action) {
      case 'home':
        openView('home');
        break;
      case 'insights':
        openView('insights');
        break;
      case 'analysis':
        openView('board');
        setMobileBoardTab('engine');
        break;
      case 'review':
        openView('board');
        setMobileBoardTab('review');
        pulsePanel(document.getElementById('review-panel'));
        break;
      case 'sparring':
        openView('board');
        setMobileBoardTab('play');
        switchTrainerSubtab('bot');
        pulsePanel(document.getElementById('trainer-panel'));
        break;
      case 'blunder-training':
        openView('board');
        setMobileBoardTab('play');
        switchTrainerSubtab('drill');
        pulsePanel(document.getElementById('trainer-panel'));
        break;
      case 'editor':
      case 'board-setup': {
        openView('board');
        setTimeout(() => {
          const editBtn = document.getElementById('btn-edit-board');
          if (editBtn) editBtn.click();
        }, 40);
        break;
      }
      case 'import': {
        const importBtn = document.getElementById('open-import-btn');
        if (importBtn) importBtn.click();
        break;
      }
      case 'library': {
        if (window.KiyoLibrary && typeof window.KiyoLibrary.open === 'function') {
          window.KiyoLibrary.open(false);
        }
        break;
      }
      case 'settings':
        openSettingsModal();
        break;
      default:
        if (UPCOMING_META[action]) {
          openComingSoonModal(action);
        }
        break;
    }
  }

  // ---- Home Dashboard Rendering ----

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderStreakCard() {
    const streak = computeStreakDays();
    const iconEl = document.getElementById('home-streak-icon');
    const countEl = document.getElementById('home-streak-count');
    const subEl = document.getElementById('home-streak-sub');

    if (iconEl) {
      iconEl.innerHTML = uiTheme === 'minecraft'
        ? getGoldenAppleSvg(streak >= 7)
        : getFlameSvg();
      iconEl.classList.toggle('is-lit', streak > 0);
    }

    if (countEl) {
      countEl.textContent = `${streak} day${streak === 1 ? '' : 's'}`;
    }

    if (subEl) {
      const todayCount = getTodayTags().length;
      if (todayCount >= 3) {
        subEl.textContent = uiTheme === 'minecraft' ? 'Full XP earned today!' : 'Daily goal complete!';
      } else if (todayCount > 0) {
        subEl.textContent = `${todayCount}/3 today · keep rolling`;
      } else {
        subEl.textContent = 'Finish 1 task to spark today';
      }
    }
  }

  function renderCoachBanner() {
    const titleEl = document.getElementById('coach-focus-title');
    const textEl = document.getElementById('coach-focus-text');
    const ctaBtn = document.getElementById('coach-focus-cta');
    if (!titleEl || !textEl || !ctaBtn) return;

    const saved = window.KiyoLibrary && typeof window.KiyoLibrary.getAll === 'function'
      ? window.KiyoLibrary.getAll()
      : [];
    const todayTags = getTodayTags();

    // Smart local coaching insight based on real saved games & daily progress
    const reviewedGames = saved.filter((g) => g.whiteAcc != null && g.blackAcc != null);

    if (reviewedGames.length > 0 && !todayTags.includes('drill')) {
      const latest = reviewedGames[0];
      const avgAcc = ((latest.whiteAcc + latest.blackAcc) / 2).toFixed(0);
      titleEl.textContent = 'Ready to patch mistakes from your last review?';
      textEl.textContent = `Your saved game "${latest.title}" averaged ${avgAcc}% accuracy. Load it on the board, run a quick review, and drill the blunders in Blunder Training.`;
      ctaBtn.textContent = 'Open Games Library';
      ctaBtn.dataset.action = 'library';
      return;
    }

    if (!todayTags.includes('sparring')) {
      titleEl.textContent = 'Warm up with a timed Blitz match vs Stockfish';
      textEl.textContent = 'Test your board vision in blind mode with live Blitz clocks and multi-premove chains, then run a 1-click Game Review right after checkmate.';
      ctaBtn.textContent = 'Start Sparring';
      ctaBtn.dataset.action = 'sparring';
      return;
    }

    if (!todayTags.includes('review')) {
      titleEl.textContent = 'Review a recent Chess.com or Lichess game';
      textEl.textContent = 'Pull any game straight from your archive, inspect Stockfish 19 Top-3 lines, toggle Threat vision, and bookmark key positions to your library.';
      ctaBtn.textContent = 'Import & Review';
      ctaBtn.dataset.action = 'import';
      return;
    }

    titleEl.textContent = 'Sharp work today — free board is wide open';
    textEl.textContent = 'Jump into the Analysis Board to test new opening ideas, explore Human Moves mode, or set up a custom endgame in the Board Editor.';
    ctaBtn.textContent = 'Open Analysis Board';
    ctaBtn.dataset.action = 'analysis';
  }

  function renderWeekStrip() {
    const stripEl = document.getElementById('home-week-strip');
    const doneEl = document.getElementById('home-week-done');
    if (!stripEl) return;

    const week = getCurrentWeekDates();
    const activeDays = week.filter((d) => d.pips > 0).length;
    if (doneEl) doneEl.textContent = `${activeDays}/7 days`;

    stripEl.innerHTML = week
      .map((day) => {
        const pipsHtml = [0, 1, 2]
          .map((i) => `<span class="week-pip${i < day.pips ? ' is-filled' : ''}"></span>`)
          .join('');
        return `
          <div class="week-day-card${day.isToday ? ' is-today' : ''}${day.pips >= 3 ? ' is-complete' : ''}">
            <span class="week-day-name">${day.label}</span>
            <div class="week-day-pips">${pipsHtml}</div>
          </div>`;
      })
      .join('');
  }

  function renderTodaysSet() {
    const todayTags = getTodayTags();
    const completedCount = Math.min(3, todayTags.length);
    const pill = document.getElementById('home-set-progress');
    if (pill) pill.textContent = `${completedCount}/3`;

    const sparPip = document.getElementById('set-sparring-pip');
    const revPip = document.getElementById('set-review-pip');
    if (sparPip) {
      const done = todayTags.includes('sparring');
      sparPip.innerHTML = `<span class="set-pip-box${done ? ' is-filled' : ''}"></span><span>${done ? '1/1 done' : '0/1'}</span>`;
    }
    if (revPip) {
      const done = todayTags.includes('review');
      revPip.innerHTML = `<span class="set-pip-box${done ? ' is-filled' : ''}"></span><span>${done ? '1/1 done' : '0/1'}</span>`;
    }
  }

  function loadLibraryEntryFromHome(entry) {
    if (!entry || !window.KiyoBoard) return;
    openView('board');

    const DEFAULT_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const isCustomStart = entry.startFen && entry.startFen !== DEFAULT_FEN;

    if (!isCustomStart && entry.pgn && window.KiyoImport && typeof window.KiyoImport.loadPgn === 'function') {
      const res = window.KiyoImport.loadPgn(entry.pgn, {
        white: entry.white || 'White',
        whiteElo: entry.whiteElo || '',
        black: entry.black || 'Black',
        blackElo: entry.blackElo || '',
        result: entry.result || '*',
        timeControl: entry.timeControl || '',
        timeClass: entry.timeClass || '',
        source: entry.source || 'Library',
        url: entry.url || ''
      });
      if (res && res.ok) return;
    }

    const targetFen = isCustomStart ? entry.startFen : (entry.fen || DEFAULT_FEN);
    if (window.KiyoImport && typeof window.KiyoImport.loadFen === 'function') {
      window.KiyoImport.loadFen(targetFen);
    } else {
      window.KiyoBoard.loadFen(targetFen);
    }
  }

  function renderHomeGamesTab() {
    const listEl = document.getElementById('home-games-list');
    const countBadge = document.getElementById('home-games-count');
    if (!listEl) return;

    const saved = window.KiyoLibrary && typeof window.KiyoLibrary.getAll === 'function'
      ? window.KiyoLibrary.getAll()
      : [];

    if (countBadge) {
      countBadge.textContent = saved.length ? String(saved.length) : '';
      countBadge.hidden = saved.length === 0;
    }

    if (!saved.length) {
      listEl.innerHTML = `
        <div class="home-empty-games">
          <p>No saved games or positions yet.</p>
          <p class="muted-text">Play a Sparring match or import a game from Chess.com / Lichess and hit <strong>Save</strong> to build your personal vault.</p>
        </div>`;
      return;
    }

    listEl.innerHTML = saved
      .slice(0, 12)
      .map((item) => {
        const moveText = item.kind === 'game' ? `${Math.ceil((item.plies || 0) / 2)} moves` : 'FEN Setup';
        const accBadge = item.whiteAcc != null && item.blackAcc != null
          ? `<span class="lib-acc-pill">${item.whiteAcc.toFixed(0)}% / ${item.blackAcc.toFixed(0)}%</span>`
          : '';
        const opening = [item.eco, item.openingName].filter(Boolean).join(' · ');

        return `
          <button type="button" class="home-game-row" data-home-game-id="${escapeHtml(item.id)}">
            <div class="home-game-row-main">
              <div class="home-game-row-top">
                <span class="lib-kind-tag is-${escapeHtml(item.kind)}">${item.kind === 'game' ? 'Game' : 'FEN'}</span>
                <span class="home-game-row-title">${item.pinned ? '★ ' : ''}${escapeHtml(item.title)}</span>
                ${accBadge}
              </div>
              <div class="home-game-row-sub">${escapeHtml([opening, moveText, item.source].filter(Boolean).join(' · '))}</div>
            </div>
            <span class="home-game-open-pill">Analyze ▶</span>
          </button>`;
      })
      .join('');

    listEl.querySelectorAll('[data-home-game-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.homeGameId;
        const entry = saved.find((it) => it.id === id);
        if (entry) loadLibraryEntryFromHome(entry);
      });
    });
  }

  function renderHomeDashboard() {
    renderStreakCard();
    renderCoachBanner();
    renderWeekStrip();
    renderTodaysSet();
    renderHomeGamesTab();
  }

  function renderInsightsView() {
    const saved = window.KiyoLibrary && typeof window.KiyoLibrary.getAll === 'function'
      ? window.KiyoLibrary.getAll()
      : [];
    const reviewed = saved.filter((g) => g.whiteAcc != null && g.blackAcc != null);
    const avgAcc = reviewed.length
      ? (reviewed.reduce((sum, g) => sum + (g.whiteAcc + g.blackAcc) / 2, 0) / reviewed.length).toFixed(1) + '%'
      : '—';

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };

    setVal('ins-streak', `${computeStreakDays()}d`);
    setVal('ins-sessions', activityData.totalSessions || 0);
    setVal('ins-saved', saved.length);
    setVal('ins-accuracy', avgAcc);
  }

  // ---- Horizontal Mobile Eval Bar Sync ----

  function setupMobileEvalBarSync() {
    const evalBar = document.getElementById('eval-bar');
    const evalFill = document.getElementById('eval-fill');
    if (!evalBar || !evalFill) return;

    const syncPct = () => {
      const h = evalFill.style.height || '50%';
      evalBar.style.setProperty('--eval-pct', h);
    };
    syncPct();

    const observer = new MutationObserver(syncPct);
    observer.observe(evalFill, { attributes: true, attributeFilter: ['style'] });
  }

  // ---- Integration Hooks (Auto-switch to Board on Load + Record Daily Activity) ----

  function bindCrossModuleHooks(attempts = 0) {
    if (window.KiyoBoard && typeof window.KiyoBoard.onPositionChange === 'function') {
      window.KiyoBoard.onPositionChange((payload) => {
        if (payload.reason === 'load' && currentView !== 'board') {
          openView('board');
        }
      });
    } else if (attempts < 60) {
      setTimeout(() => bindCrossModuleHooks(attempts + 1), 60);
    }

    if (window.KiyoReview && typeof window.KiyoReview.onReviewComplete === 'function') {
      window.KiyoReview.onReviewComplete(() => {
        recordActivity('review');
      });
    }

    // Detect bot match start/finish to mark daily sparring pip
    const startBotBtn = document.getElementById('btn-start-bot');
    if (startBotBtn) {
      startBotBtn.addEventListener('click', () => recordActivity('sparring'));
    }
    const startDrillBtn = document.getElementById('btn-start-drill');
    if (startDrillBtn) {
      startDrillBtn.addEventListener('click', () => recordActivity('drill'));
    }
  }

  // ---- Event Wiring ----

  function init() {
    loadActivity();

    // Restore saved UI theme (defaults to Cozy Dark if unset)
    let savedTheme = 'dark';
    try {
      const raw = localStorage.getItem(STORAGE_THEME);
      if (raw && UI_THEMES.includes(raw)) savedTheme = raw;
    } catch (_) {}
    applyUiTheme(savedTheme, false);

    // Restore desktop sidebar expanded preference
    const sidebar = document.getElementById('app-sidebar');
    try {
      if (sidebar && localStorage.getItem(STORAGE_SIDEBAR) === 'true') {
        sidebar.classList.add('is-expanded');
        document.body.classList.add('sidebar-expanded');
      }
    } catch (_) {}

    // Sidebar expand/collapse button
    const expandBtn = document.getElementById('sb-expand-btn');
    if (expandBtn && sidebar) {
      expandBtn.addEventListener('click', () => {
        const next = !sidebar.classList.contains('is-expanded');
        sidebar.classList.toggle('is-expanded', next);
        document.body.classList.toggle('sidebar-expanded', next);
        try { localStorage.setItem(STORAGE_SIDEBAR, String(next)); } catch (_) {}
      });
    }

    // Sidebar & Mobile Nav direct view buttons
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => openView(btn.dataset.view));
    });

    // Flyout trigger buttons (Desktop sidebar & Mobile bottom nav)
    document.querySelectorAll('[data-flyout]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFlyout(btn.dataset.flyout);
      });
    });

    // Flyout & Dashboard action buttons
    document.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => handleAction(btn.dataset.action));
    });

    // Close flyouts on scrim click or Esc
    const scrim = document.getElementById('flyout-scrim');
    if (scrim) scrim.addEventListener('click', closeAllFlyouts);

    document.querySelectorAll('.flyout-close-btn').forEach((btn) => {
      btn.addEventListener('click', closeAllFlyouts);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (openFlyout) closeAllFlyouts();
        closeComingSoonModal();
        closeSettingsModal();
      }
    });

    // Home Daily Plan / Games switcher
    document.querySelectorAll('.home-mode-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.homeTab;
        currentHomeTab = target;
        document.querySelectorAll('.home-mode-tab').forEach((t) => {
          const active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        const planPanel = document.getElementById('home-tab-plan');
        const gamesPanel = document.getElementById('home-tab-games');
        if (planPanel) planPanel.hidden = target !== 'plan';
        if (gamesPanel) gamesPanel.hidden = target !== 'games';
        if (target === 'games') renderHomeGamesTab();
      });
    });

    // 3-way Theme cycle triggers
    ['btn-appearance', 'sb-theme-btn', 'mob-theme-btn'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', cycleUiTheme);
    });

    // Sidebar sound button mirrors main sound button
    const sbSound = document.getElementById('sb-sound-btn');
    const mainSound = document.getElementById('btn-sound');
    if (sbSound && mainSound) {
      sbSound.addEventListener('click', () => mainSound.click());
    }

    // Settings Modal wiring
    const settingsClose = document.getElementById('settings-close-btn');
    const settingsModal = document.getElementById('settings-modal');
    if (settingsClose) settingsClose.addEventListener('click', closeSettingsModal);
    if (settingsModal) {
      settingsModal.addEventListener('click', (e) => {
        if (e.target === settingsModal) closeSettingsModal();
      });
    }

    document.querySelectorAll('[data-pick-theme]').forEach((btn) => {
      btn.addEventListener('click', () => applyUiTheme(btn.dataset.pickTheme, true));
    });

    const settingsBoardSel = document.getElementById('settings-board-select');
    const mainBoardSel = document.getElementById('board-theme');
    if (settingsBoardSel && mainBoardSel) {
      settingsBoardSel.addEventListener('change', () => {
        mainBoardSel.value = settingsBoardSel.value;
        mainBoardSel.dispatchEvent(new Event('change'));
      });
    }

    const settingsSoundCb = document.getElementById('settings-sound-toggle');
    if (settingsSoundCb && mainSound) {
      settingsSoundCb.addEventListener('change', () => {
        if (window.KiyoSound) {
          window.KiyoSound.setEnabled(settingsSoundCb.checked);
          mainSound.textContent = settingsSoundCb.checked ? '🔊 Sound' : '🔇 Muted';
          if (settingsSoundCb.checked) window.KiyoSound.play('move');
        }
      });
    }

    // Upcoming Modal wiring
    const upClose = document.getElementById('up-close-btn');
    const upOk = document.getElementById('up-ok-btn');
    const upBoard = document.getElementById('up-board-btn');
    const upModal = document.getElementById('upcoming-modal');
    if (upClose) upClose.addEventListener('click', closeComingSoonModal);
    if (upOk) upOk.addEventListener('click', closeComingSoonModal);
    if (upBoard) {
      upBoard.addEventListener('click', () => {
        closeComingSoonModal();
        openView('board');
      });
    }
    if (upModal) {
      upModal.addEventListener('click', (e) => {
        if (e.target === upModal) closeComingSoonModal();
      });
    }

    // Mobile Under-Board Panel Tabs
    document.querySelectorAll('.mob-panel-tab').forEach((btn) => {
      btn.addEventListener('click', () => setMobileBoardTab(btn.dataset.mobTab));
    });
    setMobileBoardTab('engine');

    setupMobileEvalBarSync();
    bindCrossModuleHooks();

    // Land directly on the Home Dashboard!
    openView('home');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.KiyoDashboard = {
    openView,
    handleAction,
    setTheme: (t) => applyUiTheme(t, true),
    getTheme: () => uiTheme,
    recordActivity,
    refreshHome: renderHomeDashboard
  };
})();
