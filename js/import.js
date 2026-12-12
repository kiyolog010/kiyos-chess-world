/* ============================================================================
   Kiyo's Chess World — js/import.js
   Game Importer Modal: Paste PGN/FEN, Chess.com API, Lichess API
   Exposes: window.KiyoImport
   ============================================================================ */

(function () {
  'use strict';

  const STORAGE_KEYS = {
    chesscom: 'kiyo_chesscom_username',
    lichess: 'kiyo_lichess_username'
  };

  let activeTab = 'paste';
  let currentGameMeta = null;
  let chesscomArchives = [];
  let lastChesscomUser = '';
  const loadListeners = new Set();

  // ---- Utilities ----

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function looksLikeFen(text) {
    const trimmed = text.trim();
    if (!trimmed || trimmed.includes('\n')) return false;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 4 || parts.length > 6) return false;
    const ranks = parts[0].split('/');
    if (ranks.length !== 8) return false;
    if (!/^[prnbqkPRNBQK1-8/]+$/.test(parts[0])) return false;
    if (parts[1] !== 'w' && parts[1] !== 'b') return false;
    return true;
  }

  function parsePgnHeaders(pgn) {
    const headers = {};
    const regex = /^\s*\[([A-Za-z0-9_]+)\s+"([^"]*)"\]\s*$/gm;
    let match;
    while ((match = regex.exec(pgn)) !== null) {
      headers[match[1]] = match[2];
    }
    return headers;
  }

  function formatResultDisplay(result) {
    if (!result || result === '*') return '*';
    if (result === '1/2-1/2') return '½–½';
    if (result === '1-0') return '1–0';
    if (result === '0-1') return '0–1';
    return result;
  }

  function formatDateShort(dateInput) {
    if (!dateInput) return '';
    if (typeof dateInput === 'number') {
      const d = new Date(dateInput);
      if (Number.isNaN(d.getTime())) return '';
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    }
    // PGN date format YYYY.MM.DD
    const cleaned = String(dateInput).replace(/\./g, '-');
    const d = new Date(cleaned);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    }
    return String(dateInput);
  }

  function formatChessComTimeControl(tc, timeClass) {
    if (!tc) return timeClass || '';
    if (tc.includes('/')) {
      const secs = parseInt(tc.split('/')[1], 10);
      if (!Number.isNaN(secs)) {
        const days = Math.round(secs / 86400);
        return days >= 1 ? `${days}d` : tc;
      }
      return tc;
    }
    const [baseStr, incStr] = tc.split('+');
    const base = parseInt(baseStr, 10);
    const inc = parseInt(incStr || '0', 10);
    if (Number.isNaN(base)) return tc;
    const mins = base >= 60 && base % 60 === 0 ? `${base / 60}` : `${(base / 60).toFixed(1).replace(/\.0$/, '')}`;
    return `${mins}+${inc}`;
  }

  function formatLichessClock(clock, speed) {
    if (!clock || typeof clock.initial !== 'number') {
      return speed ? capitalize(speed) : '';
    }
    const mins = clock.initial >= 60 && clock.initial % 60 === 0
      ? `${clock.initial / 60}`
      : `${(clock.initial / 60).toFixed(1).replace(/\.0$/, '')}`;
    return `${mins}+${clock.increment || 0}`;
  }

  function capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function mapChessComResult(game) {
    const wRes = game.white && game.white.result ? game.white.result : '';
    const bRes = game.black && game.black.result ? game.black.result : '';

    let result = '*';
    let reason = '';

    if (wRes === 'win') {
      result = '1-0';
      reason = prettyTermination(bRes);
    } else if (bRes === 'win') {
      result = '0-1';
      reason = prettyTermination(wRes);
    } else if (wRes || bRes) {
      result = '1/2-1/2';
      reason = prettyTermination(wRes || bRes);
    }

    return { result, reason };
  }

  function prettyTermination(code) {
    const map = {
      checkmated: 'Checkmate',
      mate: 'Checkmate',
      resigned: 'Resignation',
      resign: 'Resignation',
      timeout: 'Timeout',
      outoftime: 'Timeout',
      abandoned: 'Abandoned',
      agreed: 'Draw agreed',
      draw: 'Draw',
      repetition: 'Repetition',
      stalemate: 'Stalemate',
      insufficient: 'Insufficient material',
      '50move': '50-move rule',
      timevsinsufficient: 'Timeout vs insufficient'
    };
    return map[code] || capitalize(code || '');
  }

  function formatArchiveLabel(url) {
    const parts = url.split('/');
    const month = parseInt(parts[parts.length - 1], 10);
    const year = parseInt(parts[parts.length - 2], 10);
    if (Number.isNaN(month) || Number.isNaN(year)) return url;
    const d = new Date(year, month - 1, 1);
    return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  }

  function emitGameLoad(meta) {
    currentGameMeta = meta;
    renderGameInfoBar(meta);
    loadListeners.forEach((cb) => {
      try {
        cb(meta);
      } catch (err) {
        console.error('[KiyoImport] Listener error:', err);
      }
    });
  }

  // ---- Board Loading ----

  function loadPgnIntoBoard(rawPgn, metaOverride = {}) {
    if (!window.KiyoBoard || typeof window.KiyoBoard.loadPgn !== 'function') {
      return { ok: false, error: 'Board is still initializing. Please try again in a second.' };
    }

    const cleanedPgn = String(rawPgn || '').replace(/\r\n/g, '\n').trim();
    if (!cleanedPgn) {
      return { ok: false, error: 'Please paste a PGN or FEN first.' };
    }

    try {
      const res = window.KiyoBoard.loadPgn(cleanedPgn);
      if (res === false) {
        return { ok: false, error: 'Invalid PGN. Make sure the move notation is standard chess PGN.' };
      }
    } catch (err) {
      return { ok: false, error: `Could not parse PGN: ${err.message || 'Invalid format'}` };
    }

    const headers = parsePgnHeaders(cleanedPgn);
    const meta = {
      type: 'pgn',
      white: metaOverride.white || headers.White || 'White',
      whiteElo: metaOverride.whiteElo || (headers.WhiteElo && headers.WhiteElo !== '?' ? headers.WhiteElo : ''),
      black: metaOverride.black || headers.Black || 'Black',
      blackElo: metaOverride.blackElo || (headers.BlackElo && headers.BlackElo !== '?' ? headers.BlackElo : ''),
      result: metaOverride.result || headers.Result || '*',
      date: metaOverride.date || formatDateShort(headers.Date),
      timeControl: metaOverride.timeControl || (headers.TimeControl && headers.TimeControl !== '-' ? headers.TimeControl : ''),
      timeClass: metaOverride.timeClass || '',
      termination: metaOverride.termination || headers.Termination || '',
      event: metaOverride.event || headers.Event || '',
      source: metaOverride.source || 'PGN',
      url: metaOverride.url || headers.Link || '',
      pgn: cleanedPgn
    };

    emitGameLoad(meta);
    if (window.KiyoOpenings && typeof window.KiyoOpenings.refresh === 'function') {
      window.KiyoOpenings.refresh();
    }
    return { ok: true, meta };
  }

  function loadFenIntoBoard(rawFen) {
    if (!window.KiyoBoard || typeof window.KiyoBoard.loadFen !== 'function') {
      return { ok: false, error: 'Board is still initializing. Please try again in a second.' };
    }

    const fen = String(rawFen || '').trim();
    try {
      const res = window.KiyoBoard.loadFen(fen);
      if (res === false) {
        return { ok: false, error: 'Invalid FEN string. Check piece placement and turn fields.' };
      }
    } catch (err) {
      return { ok: false, error: `Invalid FEN: ${err.message || 'Check syntax'}` };
    }

    const meta = {
      type: 'fen',
      white: 'Custom Position',
      whiteElo: '',
      black: '',
      blackElo: '',
      result: '',
      date: '',
      timeControl: '',
      timeClass: '',
      termination: '',
      event: 'FEN Setup',
      source: 'FEN',
      url: '',
      fen
    };

    emitGameLoad(meta);
    if (window.KiyoOpenings && typeof window.KiyoOpenings.refresh === 'function') {
      window.KiyoOpenings.refresh();
    }
    return { ok: true, meta };
  }

  // ---- Loaded Game Players Bar ----

  function renderGameInfoBar(meta) {
    const bar = document.getElementById('game-info-bar');
    if (!bar) return;

    if (!meta) {
      bar.hidden = true;
      return;
    }

    if (meta.type === 'fen') {
      bar.hidden = false;
      bar.innerHTML = `
        <div class="kiyo-game-meta-row kiyo-game-meta-fen">
          <span class="kiyo-source-tag">FEN</span>
          <span class="kiyo-fen-label">Custom Position Loaded</span>
          <button type="button" class="kiyo-meta-clear-btn" id="kiyo-clear-meta-btn" title="Dismiss banner">×</button>
        </div>
      `;
    } else {
      const whiteRating = meta.whiteElo ? `<span class="kiyo-player-elo">(${escapeHtml(meta.whiteElo)})</span>` : '';
      const blackRating = meta.blackElo ? `<span class="kiyo-player-elo">(${escapeHtml(meta.blackElo)})</span>` : '';
      const subParts = [meta.source, meta.timeClass ? capitalize(meta.timeClass) : '', meta.timeControl, meta.date].filter(Boolean);
      const subText = subParts.join(' · ');

      const linkHtml = meta.url
        ? `<a href="${escapeHtml(meta.url)}" target="_blank" rel="noopener noreferrer" class="kiyo-ext-link" title="View original game">↗</a>`
        : '';

      bar.hidden = false;
      bar.innerHTML = `
        <div class="kiyo-game-meta-row">
          <div class="kiyo-player-side kiyo-player-white">
            <span class="kiyo-color-dot kiyo-dot-white" aria-hidden="true"></span>
            <span class="kiyo-player-name">${escapeHtml(meta.white)}</span>
            ${whiteRating}
          </div>

          <div class="kiyo-result-center">
            <span class="kiyo-result-score">${escapeHtml(formatResultDisplay(meta.result))}</span>
            ${subText ? `<span class="kiyo-result-sub">${escapeHtml(subText)} ${linkHtml}</span>` : ''}
          </div>

          <div class="kiyo-player-side kiyo-player-black">
            <span class="kiyo-player-name">${escapeHtml(meta.black)}</span>
            ${blackRating}
            <span class="kiyo-color-dot kiyo-dot-black" aria-hidden="true"></span>
          </div>

          <button type="button" class="kiyo-meta-clear-btn" id="kiyo-clear-meta-btn" title="Hide game info">×</button>
        </div>
      `;
    }

    const clearBtn = document.getElementById('kiyo-clear-meta-btn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        bar.hidden = true;
      });
    }
  }

  // ---- Modal Controls ----

  function getModalEl() {
    return document.getElementById('import-modal');
  }

  function openModal(tab) {
    const modal = getModalEl();
    if (!modal) return;
    if (tab && ['paste', 'chesscom', 'lichess'].includes(tab)) {
      switchTab(tab);
    }
    modal.hidden = false;
    modal.classList.add('is-open');
    document.body.classList.add('kiyo-modal-open');

    // Focus the primary input for the active tab
    setTimeout(() => {
      if (activeTab === 'paste') {
        const ta = document.getElementById('import-pgn-input');
        if (ta) ta.focus();
      } else if (activeTab === 'chesscom') {
        const inp = document.getElementById('chesscom-username-input');
        if (inp) inp.focus();
      } else if (activeTab === 'lichess') {
        const inp = document.getElementById('lichess-username-input');
        if (inp) inp.focus();
      }
    }, 30);
  }

  function closeModal() {
    const modal = getModalEl();
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.hidden = true;
    document.body.classList.remove('kiyo-modal-open');
  }

  function switchTab(tabName) {
    activeTab = tabName;
    const modal = getModalEl();
    if (!modal) return;

    modal.querySelectorAll('.kiyo-tab-btn').forEach((btn) => {
      const isActive = btn.dataset.tab === tabName;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    modal.querySelectorAll('.kiyo-tab-panel').forEach((panel) => {
      const isActive = panel.dataset.panel === tabName;
      panel.hidden = !isActive;
    });
  }

  function setStatusMessage(elId, message, type = 'info') {
    const el = document.getElementById(elId);
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      el.dataset.type = '';
      return;
    }
    el.hidden = false;
    el.dataset.type = type;
    el.textContent = message;
  }

  // ---- Shared Game List Renderer ----

  function renderGameCards(containerId, games, searchedUser, onPick) {
    const listEl = document.getElementById(containerId);
    if (!listEl) return;

    if (!games.length) {
      listEl.innerHTML = `<div class="kiyo-empty-state">No standard chess games found for this selection.</div>`;
      return;
    }

    const userLower = (searchedUser || '').trim().toLowerCase();

    listEl.innerHTML = games
      .map((g, idx) => {
        const isWhite = g.white.toLowerCase() === userLower;
        const isBlack = g.black.toLowerCase() === userLower;

        let outcomeClass = 'draw';
        let outcomeText = 'Draw';
        if (g.result === '1-0') {
          outcomeClass = isWhite ? 'win' : isBlack ? 'loss' : 'neutral';
          outcomeText = isWhite ? 'Win' : isBlack ? 'Loss' : '1–0';
        } else if (g.result === '0-1') {
          outcomeClass = isBlack ? 'win' : isWhite ? 'loss' : 'neutral';
          outcomeText = isBlack ? 'Win' : isWhite ? 'Loss' : '0–1';
        }

        const tcLabel = [g.timeClass ? capitalize(g.timeClass) : '', g.timeControl].filter(Boolean).join(' · ');
        const subMeta = [g.termination, g.date].filter(Boolean).join(' · ');

        return `
          <button type="button" class="kiyo-game-card" data-game-index="${idx}">
            <div class="kiyo-game-card-top">
              <span class="kiyo-tc-pill">${escapeHtml(tcLabel || 'Chess')}</span>
              <span class="kiyo-outcome-pill is-${outcomeClass}">${escapeHtml(outcomeText)} · ${escapeHtml(formatResultDisplay(g.result))}</span>
            </div>
            <div class="kiyo-game-card-players">
              <div class="kiyo-card-player ${isWhite ? 'is-me' : ''}">
                <span class="kiyo-color-dot kiyo-dot-white"></span>
                <span class="kiyo-card-name">${escapeHtml(g.white)}</span>
                ${g.whiteElo ? `<span class="kiyo-card-elo">${escapeHtml(g.whiteElo)}</span>` : ''}
              </div>
              <div class="kiyo-card-player ${isBlack ? 'is-me' : ''}">
                <span class="kiyo-color-dot kiyo-dot-black"></span>
                <span class="kiyo-card-name">${escapeHtml(g.black)}</span>
                ${g.blackElo ? `<span class="kiyo-card-elo">${escapeHtml(g.blackElo)}</span>` : ''}
              </div>
            </div>
            <div class="kiyo-game-card-bottom">
              <span class="kiyo-card-opening">${escapeHtml(g.opening || subMeta)}</span>
              ${g.opening && subMeta ? `<span class="kiyo-card-date">${escapeHtml(subMeta)}</span>` : ''}
            </div>
          </button>
        `;
      })
      .join('');

    listEl.querySelectorAll('.kiyo-game-card').forEach((card) => {
      card.addEventListener('click', () => {
        const index = parseInt(card.dataset.gameIndex, 10);
        const picked = games[index];
        if (picked) onPick(picked);
      });
    });
  }

  // ---- Chess.com Fetcher ----

  async function fetchChessComArchives(username) {
    const cleanUser = username.trim();
    if (!cleanUser) {
      setStatusMessage('chesscom-status', 'Enter a Chess.com username.', 'error');
      return;
    }

    localStorage.setItem(STORAGE_KEYS.chesscom, cleanUser);
    lastChesscomUser = cleanUser;

    const listEl = document.getElementById('chesscom-games-list');
    const monthWrap = document.getElementById('chesscom-month-wrap');
    const monthSelect = document.getElementById('chesscom-month-select');

    setStatusMessage('chesscom-status', `Looking up "${cleanUser}" on Chess.com…`, 'loading');
    if (listEl) listEl.innerHTML = '';
    if (monthWrap) monthWrap.hidden = true;

    try {
      const archRes = await fetch(
        `https://api.chess.com/pub/player/${encodeURIComponent(cleanUser.toLowerCase())}/games/archives`
      );

      if (archRes.status === 404) {
        setStatusMessage('chesscom-status', `User "${cleanUser}" was not found on Chess.com.`, 'error');
        return;
      }
      if (!archRes.ok) {
        throw new Error(`Chess.com API returned ${archRes.status}`);
      }

      const archData = await archRes.json();
      const archives = Array.isArray(archData.archives) ? archData.archives.slice().reverse() : [];

      if (!archives.length) {
        setStatusMessage('chesscom-status', `No archived games found for "${cleanUser}".`, 'info');
        return;
      }

      chesscomArchives = archives;

      if (monthSelect && monthWrap) {
        monthSelect.innerHTML = archives
          .slice(0, 24)
          .map((url, idx) => `<option value="${idx}">${escapeHtml(formatArchiveLabel(url))}</option>`)
          .join('');
        monthWrap.hidden = false;
      }

      await fetchChessComMonth(0, true);
    } catch (err) {
      console.error('[KiyoImport] Chess.com error:', err);
      setStatusMessage('chesscom-status', 'Could not reach Chess.com right now. Check your connection and try again.', 'error');
    }
  }

  async function fetchChessComMonth(archiveIndex, autoFallbackIfEmpty = false) {
    const archiveUrl = chesscomArchives[archiveIndex];
    if (!archiveUrl) return;

    const listEl = document.getElementById('chesscom-games-list');
    const label = formatArchiveLabel(archiveUrl);
    setStatusMessage('chesscom-status', `Loading ${label} games…`, 'loading');
    if (listEl) listEl.innerHTML = '';

    try {
      const res = await fetch(archiveUrl);
      if (!res.ok) throw new Error(`Status ${res.status}`);
      const data = await res.json();

      const rawGames = Array.isArray(data.games) ? data.games : [];
      const standardGames = rawGames
        .filter((g) => g && g.pgn && (!g.rules || g.rules === 'chess'))
        .reverse();

      // If current month is empty (e.g., start of month), fall back once to previous month
      if (!standardGames.length && autoFallbackIfEmpty && chesscomArchives.length > archiveIndex + 1) {
        const monthSelect = document.getElementById('chesscom-month-select');
        if (monthSelect) monthSelect.value = String(archiveIndex + 1);
        await fetchChessComMonth(archiveIndex + 1, false);
        return;
      }

      const mapped = standardGames.map((g) => {
        const { result, reason } = mapChessComResult(g);
        const headers = parsePgnHeaders(g.pgn);
        let openingName = '';
        if (headers.ECOUrl) {
          const slug = headers.ECOUrl.split('/').pop() || '';
          openingName = slug.replace(/-/g, ' ');
        }
        return {
          source: 'Chess.com',
          white: (g.white && g.white.username) || 'White',
          whiteElo: g.white && g.white.rating ? String(g.white.rating) : '',
          black: (g.black && g.black.username) || 'Black',
          blackElo: g.black && g.black.rating ? String(g.black.rating) : '',
          result,
          termination: reason,
          timeClass: g.time_class || '',
          timeControl: formatChessComTimeControl(g.time_control, g.time_class),
          date: g.end_time ? formatDateShort(g.end_time * 1000) : '',
          opening: openingName,
          url: g.url || '',
          pgn: g.pgn
        };
      });

      setStatusMessage(
        'chesscom-status',
        mapped.length ? `Showing ${mapped.length} game${mapped.length === 1 ? '' : 's'} from ${label}` : '',
        'success'
      );

      renderGameCards('chesscom-games-list', mapped, lastChesscomUser, (picked) => {
        const result = loadPgnIntoBoard(picked.pgn, picked);
        if (result.ok) {
          closeModal();
        } else {
          setStatusMessage('chesscom-status', result.error, 'error');
        }
      });
    } catch (err) {
      console.error('[KiyoImport] Chess.com month fetch error:', err);
      setStatusMessage('chesscom-status', `Failed to load games for ${label}.`, 'error');
    }
  }

  // ---- Lichess Fetcher ----

  async function fetchLichessGames(username) {
    const cleanUser = username.trim();
    if (!cleanUser) {
      setStatusMessage('lichess-status', 'Enter a Lichess username.', 'error');
      return;
    }

    localStorage.setItem(STORAGE_KEYS.lichess, cleanUser);
    const listEl = document.getElementById('lichess-games-list');
    setStatusMessage('lichess-status', `Fetching recent games for "${cleanUser}" on Lichess…`, 'loading');
    if (listEl) listEl.innerHTML = '';

    const url =
      `https://lichess.org/api/games/user/${encodeURIComponent(cleanUser)}` +
      `?max=25&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence` +
      `&pgnInJson=true&opening=true&clocks=false&evals=false`;

    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/x-ndjson' }
      });

      if (res.status === 404) {
        setStatusMessage('lichess-status', `User "${cleanUser}" was not found on Lichess.`, 'error');
        return;
      }
      if (res.status === 429) {
        setStatusMessage('lichess-status', 'Lichess rate limit reached — wait a few seconds and try again.', 'error');
        return;
      }
      if (!res.ok) {
        throw new Error(`Lichess API returned ${res.status}`);
      }

      const ndjson = await res.text();
      const lines = ndjson
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

      const parsedGames = [];
      for (const line of lines) {
        try {
          const g = JSON.parse(line);
          if (!g || !g.pgn) continue;

          const whitePlayer = g.players && g.players.white ? g.players.white : {};
          const blackPlayer = g.players && g.players.black ? g.players.black : {};

          const whiteName =
            (whitePlayer.user && whitePlayer.user.name) ||
            (whitePlayer.aiLevel ? `Stockfish Lv.${whitePlayer.aiLevel}` : 'Anonymous');
          const blackName =
            (blackPlayer.user && blackPlayer.user.name) ||
            (blackPlayer.aiLevel ? `Stockfish Lv.${blackPlayer.aiLevel}` : 'Anonymous');

          let result = '1/2-1/2';
          if (g.winner === 'white') result = '1-0';
          else if (g.winner === 'black') result = '0-1';
          else if (g.status === 'aborted' || g.status === 'noStart') result = '*';

          parsedGames.push({
            source: 'Lichess',
            white: whiteName,
            whiteElo: whitePlayer.rating ? String(whitePlayer.rating) : '',
            black: blackName,
            blackElo: blackPlayer.rating ? String(blackPlayer.rating) : '',
            result,
            termination: prettyTermination(g.status),
            timeClass: g.speed || g.perf || '',
            timeControl: formatLichessClock(g.clock, g.speed),
            date: g.createdAt ? formatDateShort(g.createdAt) : '',
            opening: g.opening && g.opening.name ? `${g.opening.eco ? g.opening.eco + ' · ' : ''}${g.opening.name}` : '',
            url: g.id ? `https://lichess.org/${g.id}` : '',
            pgn: g.pgn
          });
        } catch (_) {
          // Ignore unparseable NDJSON line
        }
      }

      setStatusMessage(
        'lichess-status',
        parsedGames.length
          ? `Showing ${parsedGames.length} recent game${parsedGames.length === 1 ? '' : 's'} for ${cleanUser}`
          : '',
        'success'
      );

      renderGameCards('lichess-games-list', parsedGames, cleanUser, (picked) => {
        const result = loadPgnIntoBoard(picked.pgn, picked);
        if (result.ok) {
          closeModal();
        } else {
          setStatusMessage('lichess-status', result.error, 'error');
        }
      });
    } catch (err) {
      console.error('[KiyoImport] Lichess error:', err);
      setStatusMessage('lichess-status', 'Could not reach Lichess right now. Check your connection and try again.', 'error');
    }
  }

  // ---- Wire Up DOM ----

  function initUI() {
    const modal = getModalEl();
    if (!modal) return;

    // Open triggers (#open-import-btn or any [data-open-import])
    document.querySelectorAll('#open-import-btn, [data-open-import]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTab = btn.dataset.openImport || activeTab || 'paste';
        openModal(targetTab);
      });
    });

    // Close triggers
    const closeBtn = document.getElementById('import-modal-close');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.hidden) {
        closeModal();
      }
    });

    // Tabs
    modal.querySelectorAll('.kiyo-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Tab 1: Paste PGN / FEN
    const pgnInput = document.getElementById('import-pgn-input');
    const loadPasteBtn = document.getElementById('import-paste-load-btn');
    const clipboardBtn = document.getElementById('import-clipboard-btn');
    const clearPasteBtn = document.getElementById('import-paste-clear-btn');

    if (loadPasteBtn && pgnInput) {
      loadPasteBtn.addEventListener('click', () => {
        const text = pgnInput.value.trim();
        if (!text) {
          setStatusMessage('paste-status', 'Paste a PGN or FEN string first.', 'error');
          return;
        }
        setStatusMessage('paste-status', '');
        const res = looksLikeFen(text) ? loadFenIntoBoard(text) : loadPgnIntoBoard(text);
        if (res.ok) {
          closeModal();
        } else {
          setStatusMessage('paste-status', res.error, 'error');
        }
      });
    }

    if (clipboardBtn && pgnInput) {
      clipboardBtn.addEventListener('click', async () => {
        try {
          const clipText = await navigator.clipboard.readText();
          if (clipText) {
            pgnInput.value = clipText;
            setStatusMessage('paste-status', 'Pasted from clipboard!', 'info');
          }
        } catch (_) {
          setStatusMessage('paste-status', 'Clipboard access blocked — press Ctrl+V inside the box.', 'info');
          pgnInput.focus();
        }
      });
    }

    if (clearPasteBtn && pgnInput) {
      clearPasteBtn.addEventListener('click', () => {
        pgnInput.value = '';
        setStatusMessage('paste-status', '');
        pgnInput.focus();
      });
    }

    // Tab 2: Chess.com
    const ccForm = document.getElementById('chesscom-search-form');
    const ccInput = document.getElementById('chesscom-username-input');
    const ccMonthSelect = document.getElementById('chesscom-month-select');

    if (ccInput) {
      const saved = localStorage.getItem(STORAGE_KEYS.chesscom);
      if (saved) ccInput.value = saved;
    }

    if (ccForm && ccInput) {
      ccForm.addEventListener('submit', (e) => {
        e.preventDefault();
        fetchChessComArchives(ccInput.value);
      });
    }

    if (ccMonthSelect) {
      ccMonthSelect.addEventListener('change', () => {
        const idx = parseInt(ccMonthSelect.value, 10);
        if (!Number.isNaN(idx)) fetchChessComMonth(idx, false);
      });
    }

    // Tab 3: Lichess
    const liForm = document.getElementById('lichess-search-form');
    const liInput = document.getElementById('lichess-username-input');

    if (liInput) {
      const saved = localStorage.getItem(STORAGE_KEYS.lichess);
      if (saved) liInput.value = saved;
    }

    if (liForm && liInput) {
      liForm.addEventListener('submit', (e) => {
        e.preventDefault();
        fetchLichessGames(liInput.value);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    initUI();
  }

  // ---- Public API ----

  window.KiyoImport = {
    openModal,
    closeModal,
    loadPgn: loadPgnIntoBoard,
    loadFen: loadFenIntoBoard,
    getGameMeta: () => currentGameMeta,
    onGameLoad: (cb) => {
      if (typeof cb === 'function') loadListeners.add(cb);
      return () => loadListeners.delete(cb);
    }
  };
})();
