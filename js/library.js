/* ============================================================================
   Kiyo's Chess World — js/library.js
   Phase 5.3: Saved Games & Positions Library (localStorage + JSON Backup)
     - Save games (with players, ECO, accuracy, notes) or custom FEN setups
     - Search, Filter (All / Games / Positions / Starred), Pin & Inline Edit
     - 1-Click Load into Board + JSON Export/Import Backup
   Exposes: window.KiyoLibrary
   ============================================================================ */

(function () {
  'use strict';

  const STORAGE_KEY = 'kiyo_saved_library_v1';
  const DEFAULT_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  let items = [];
  let modalEl = null;
  let isOpen = false;
  let activeFilter = 'all'; // 'all' | 'game' | 'position' | 'starred'
  let searchQuery = '';
  let editingId = null;
  let confirmDeleteId = null;

  // ---- Storage ----

  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      updateCountBadge();
      return { ok: true };
    } catch (err) {
      console.error('[KiyoLibrary] Storage save failed:', err);
      return { ok: false, error: 'Browser storage is full — delete old items or export a JSON backup.' };
    }
  }

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatShortDate(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatResultDisplay(res) {
    if (!res || res === '*') return '';
    if (res === '1/2-1/2') return '½–½';
    if (res === '1-0') return '1–0';
    if (res === '0-1') return '0–1';
    return res;
  }

  function updateCountBadge() {
    const badge = document.getElementById('library-count-badge');
    if (!badge) return;
    if (items.length > 0) {
      badge.textContent = String(items.length);
      badge.hidden = false;
    } else {
      badge.textContent = '';
      badge.hidden = true;
    }
  }

  // ---- Snapshot Current Board State ----

  function getMatchingReviewReport(history, startFen) {
    if (startFen !== DEFAULT_FEN) return null;
    if (!window.KiyoReview || typeof window.KiyoReview.getReport !== 'function') return null;
    const report = window.KiyoReview.getReport();
    if (!report || !Array.isArray(report.moves) || report.moves.length !== history.length) {
      return null;
    }
    for (let i = 0; i < history.length; i++) {
      if (report.moves[i].san !== history[i].san) return null;
    }
    return report;
  }

  function detectBoardSnapshot() {
    const history = window.KiyoBoard && typeof window.KiyoBoard.getHistory === 'function'
      ? window.KiyoBoard.getHistory()
      : [];
    const startFen = window.KiyoBoard && typeof window.KiyoBoard.getStartFen === 'function'
      ? window.KiyoBoard.getStartFen()
      : DEFAULT_FEN;
    const currentFen = window.KiyoBoard && typeof window.KiyoBoard.getFen === 'function'
      ? window.KiyoBoard.getFen()
      : DEFAULT_FEN;
    const meta = window.KiyoImport && typeof window.KiyoImport.getGameMeta === 'function'
      ? window.KiyoImport.getGameMeta()
      : null;

    const isCustomStart = startFen !== DEFAULT_FEN;
    const kind = history.length > 0 ? 'game' : 'position';
    const report = getMatchingReviewReport(history, startFen);

    // Detect opening
    let eco = '';
    let openingName = '';
    if (report && report.opening) {
      eco = report.opening.eco || '';
      openingName = report.opening.name || '';
    } else if (!isCustomStart && history.length && window.KiyoOpenings) {
      if (typeof window.KiyoOpenings.getBookPlies === 'function') {
        const bp = window.KiyoOpenings.getBookPlies(history);
        if (bp && bp.opening) {
          eco = bp.opening.eco || '';
          openingName = bp.opening.name || '';
        }
      }
      if (!openingName && typeof window.KiyoOpenings.detect === 'function') {
        const info = window.KiyoOpenings.detect(history, history.length, currentFen);
        if (info && info.status === 'opening') {
          eco = info.eco || '';
          openingName = info.name || '';
        }
      }
    }

    // Detect result
    let result = (meta && meta.type === 'pgn' && meta.result) ? meta.result : '*';
    if (typeof window.Chess === 'function' && history.length) {
      try {
        const g = new window.Chess(startFen);
        for (let i = 0; i < history.length; i++) {
          g.move({ from: history[i].from, to: history[i].to, promotion: history[i].promotion });
        }
        if (g.isCheckmate()) result = g.turn() === 'w' ? '0-1' : '1-0';
        else if (g.isDraw()) result = '1/2-1/2';
      } catch (_) {}
    }

    const white = (meta && meta.type === 'pgn' && meta.white) ? meta.white : 'White';
    const black = (meta && meta.type === 'pgn' && meta.black) ? meta.black : 'Black';

    // Build clean PGN for standard-start games, plus raw move list for custom-start games
    let pgn = '';
    if (!isCustomStart && history.length) {
      if (window.KiyoExport && typeof window.KiyoExport.buildPgn === 'function') {
        pgn = window.KiyoExport.buildPgn({ headers: true, symbols: false, evals: false, comments: false });
      } else if (window.KiyoBoard && typeof window.KiyoBoard.exportPgn === 'function') {
        pgn = window.KiyoBoard.exportPgn();
      }
    }

    const compactMoves = history.map((m) => ({
      from: m.from,
      to: m.to,
      promotion: m.promotion || undefined
    }));

    // Smart default title
    let defaultTitle = '';
    if (kind === 'position') {
      defaultTitle = isCustomStart ? 'Custom Board Setup' : 'Starting Position';
    } else if (meta && meta.type === 'pgn' && (meta.white !== 'White' || meta.black !== 'Black')) {
      defaultTitle = `${white} vs ${black}`;
    } else if (openingName) {
      defaultTitle = openingName;
    } else {
      defaultTitle = `Saved Game (${Math.ceil(history.length / 2)} moves)`;
    }

    return {
      kind,
      defaultTitle,
      startFen,
      fen: currentFen,
      pgn,
      moves: compactMoves,
      plies: history.length,
      white,
      black,
      whiteElo: (meta && meta.type === 'pgn' && meta.whiteElo) || '',
      blackElo: (meta && meta.type === 'pgn' && meta.blackElo) || '',
      result,
      source: (meta && meta.source) || (kind === 'position' ? 'FEN' : 'Local'),
      timeControl: (meta && meta.timeControl) || '',
      timeClass: (meta && meta.timeClass) || '',
      url: (meta && meta.url) || '',
      eco,
      openingName,
      whiteAcc: report ? report.whiteAccuracy : null,
      blackAcc: report ? report.blackAccuracy : null,
      reviewDepth: report ? report.depth : null
    };
  }

  function saveCurrent(customTitle, customNote) {
    const snap = detectBoardSnapshot();
    const title = String(customTitle || '').trim() || snap.defaultTitle;
    const note = String(customNote || '').trim();

    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      note,
      kind: snap.kind,
      startFen: snap.startFen,
      fen: snap.fen,
      pgn: snap.pgn,
      moves: snap.moves,
      plies: snap.plies,
      white: snap.white,
      black: snap.black,
      whiteElo: snap.whiteElo,
      blackElo: snap.blackElo,
      result: snap.result,
      source: snap.source,
      timeControl: snap.timeControl,
      timeClass: snap.timeClass,
      url: snap.url,
      eco: snap.eco,
      openingName: snap.openingName,
      whiteAcc: snap.whiteAcc,
      blackAcc: snap.blackAcc,
      reviewDepth: snap.reviewDepth,
      pinned: false,
      savedAt: Date.now()
    };

    items.unshift(entry);
    const res = saveToStorage();
    if (!res.ok) {
      items.shift();
      return res;
    }
    return { ok: true, entry };
  }

  // ---- Load Saved Entry onto Main Board ----

  function loadEntryIntoBoard(entry) {
    if (!entry || !window.KiyoBoard) return false;

    if (window.KiyoTrainer && typeof window.KiyoTrainer.stop === 'function') {
      const m = typeof window.KiyoTrainer.getMode === 'function' ? window.KiyoTrainer.getMode() : 'idle';
      if (m !== 'idle') window.KiyoTrainer.stop();
    }

    const isCustomStart = entry.startFen && entry.startFen !== DEFAULT_FEN;

    // Case 1: Standard-start game with PGN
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
        url: entry.url || '',
        date: formatShortDate(entry.savedAt)
      });
      if (res && res.ok) return true;
    }

    // Case 2: Custom FEN position (with or without moves)
    const targetFen = isCustomStart ? entry.startFen : (entry.fen || DEFAULT_FEN);
    if (window.KiyoImport && typeof window.KiyoImport.loadFen === 'function') {
      window.KiyoImport.loadFen(targetFen);
    } else {
      window.KiyoBoard.loadFen(targetFen);
    }

    if (Array.isArray(entry.moves) && entry.moves.length > 0) {
      const wasSound = window.KiyoSound && typeof window.KiyoSound.isEnabled === 'function'
        ? window.KiyoSound.isEnabled()
        : false;
      if (wasSound && window.KiyoSound) window.KiyoSound.setEnabled(false);
      try {
        for (let i = 0; i < entry.moves.length; i++) {
          const mv = entry.moves[i];
          window.KiyoBoard.makeMove(mv.from, mv.to, mv.promotion, { silentHook: true });
        }
      } finally {
        if (wasSound && window.KiyoSound) window.KiyoSound.setEnabled(true);
      }
    }

    return true;
  }

  // ---- Modal Construction ----

  function ensureModal() {
    if (modalEl) return modalEl;

    const backdrop = document.createElement('div');
    backdrop.id = 'library-modal';
    backdrop.className = 'kiyo-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'library-modal-title');
    backdrop.hidden = true;

    backdrop.innerHTML = `
      <div class="kiyo-modal-card lib-modal-card">
        <div class="kiyo-modal-header ed-modal-header">
          <div>
            <h2 id="library-modal-title" class="kiyo-modal-title">Saved Games Library</h2>
            <p class="kiyo-modal-subtitle">Bookmark your best games, bot matches, and custom setups locally.</p>
          </div>
          <button type="button" id="lib-close-btn" class="kiyo-modal-close" aria-label="Close library">×</button>
        </div>

        <div class="kiyo-modal-body lib-body">
          <!-- Quick Save Current Board Form -->
          <form id="lib-save-form" class="lib-save-box">
            <div class="lib-save-head">
              <span class="ed-section-label">Save Current Board</span>
              <span id="lib-snap-pill" class="lib-snap-pill"></span>
            </div>
            <div class="lib-save-inputs">
              <input type="text" id="lib-title-input" class="kiyo-text-input" placeholder="Game or position title…" maxlength="80" autocomplete="off" />
              <input type="text" id="lib-note-input" class="kiyo-text-input" placeholder="Optional note (e.g. Missed tactic on move 18)" maxlength="140" autocomplete="off" />
            </div>
            <div class="lib-save-actions">
              <button type="submit" id="lib-save-submit" class="kiyo-btn-primary">Save to Library</button>
            </div>
          </form>

          <div id="lib-status" class="kiyo-import-status" hidden></div>

          <!-- Search + Filter Bar -->
          <div class="lib-toolbar">
            <input type="search" id="lib-search-input" class="kiyo-text-input lib-search-input" placeholder="Search title, player, opening, or note…" autocomplete="off" />
            <div class="lib-filter-pills" role="tablist">
              <button type="button" class="lib-filter-btn is-active" data-lib-filter="all">All</button>
              <button type="button" class="lib-filter-btn" data-lib-filter="game">Games</button>
              <button type="button" class="lib-filter-btn" data-lib-filter="position">Positions</button>
              <button type="button" class="lib-filter-btn" data-lib-filter="starred">★ Starred</button>
            </div>
          </div>

          <!-- Saved Items List -->
          <div id="lib-list" class="lib-list"></div>

          <!-- Backup / Restore Footer -->
          <div class="lib-footer">
            <span id="lib-count-summary" class="lib-count-summary">0 saved items</span>
            <div class="lib-backup-actions">
              <button type="button" id="lib-backup-btn" class="btn-tiny" title="Download all saved games as a JSON backup file">Backup JSON</button>
              <button type="button" id="lib-restore-btn" class="btn-tiny" title="Import a previously saved JSON backup">Restore JSON</button>
              <input type="file" id="lib-restore-file" accept=".json,application/json" hidden />
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);
    modalEl = backdrop;
    wireModalEvents();
    return modalEl;
  }

  function setStatus(msg, type = 'info') {
    const el = document.getElementById('lib-status');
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

  function prefillSaveForm() {
    const snap = detectBoardSnapshot();
    const titleInp = document.getElementById('lib-title-input');
    const noteInp = document.getElementById('lib-note-input');
    const pill = document.getElementById('lib-snap-pill');

    if (titleInp) titleInp.value = snap.defaultTitle;
    if (noteInp) noteInp.value = '';
    if (pill) {
      const parts = [];
      parts.push(snap.kind === 'game' ? `${Math.ceil(snap.plies / 2)} moves` : 'Custom FEN');
      if (snap.eco) parts.push(snap.eco);
      if (snap.whiteAcc != null && snap.blackAcc != null) {
        parts.push(`Acc ${snap.whiteAcc.toFixed(0)}% / ${snap.blackAcc.toFixed(0)}%`);
      }
      pill.textContent = parts.join(' · ');
    }
  }

  function getFilteredItems() {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        if (activeFilter === 'game' && item.kind !== 'game') return false;
        if (activeFilter === 'position' && item.kind !== 'position') return false;
        if (activeFilter === 'starred' && !item.pinned) return false;
        if (!q) return true;

        const haystack = [
          item.title,
          item.note,
          item.white,
          item.black,
          item.openingName,
          item.eco,
          item.source
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return haystack.includes(q);
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return (b.savedAt || 0) - (a.savedAt || 0);
      });
  }

  function renderList() {
    const listEl = document.getElementById('lib-list');
    const summaryEl = document.getElementById('lib-count-summary');
    if (!listEl) return;

    const filtered = getFilteredItems();

    if (summaryEl) {
      summaryEl.textContent = `${items.length} saved item${items.length === 1 ? '' : 's'}${filtered.length !== items.length ? ` (${filtered.length} shown)` : ''}`;
    }

    if (!filtered.length) {
      const emptyMsg = items.length === 0
        ? 'Your library is empty. Play, import, or set up a position and click "Save to Library" above!'
        : 'No saved items match your current search or filter.';
      listEl.innerHTML = `<div class="kiyo-empty-state">${escapeHtml(emptyMsg)}</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((item) => {
        const isEditing = editingId === item.id;
        const isConfirmDel = confirmDeleteId === item.id;
        const resDisplay = formatResultDisplay(item.result);
        const moveText = item.kind === 'game' ? `${Math.ceil((item.plies || 0) / 2)} moves` : 'Position';
        const openingText = [item.eco, item.openingName].filter(Boolean).join(' · ');

        const accHtml = item.whiteAcc != null && item.blackAcc != null
          ? `<span class="lib-acc-pill" title="Game Review Accuracy (White / Black)">${item.whiteAcc.toFixed(1)}% / ${item.blackAcc.toFixed(1)}%</span>`
          : '';

        const metaBits = [
          moveText,
          resDisplay,
          item.source && item.source !== 'Local' ? item.source : '',
          formatShortDate(item.savedAt)
        ].filter(Boolean).join(' · ');

        if (isEditing) {
          return `
            <div class="lib-card is-editing" data-lib-id="${escapeHtml(item.id)}">
              <div class="lib-edit-fields">
                <input type="text" class="kiyo-text-input lib-edit-title" value="${escapeHtml(item.title)}" maxlength="80" placeholder="Title" />
                <input type="text" class="kiyo-text-input lib-edit-note" value="${escapeHtml(item.note || '')}" maxlength="140" placeholder="Optional note" />
              </div>
              <div class="lib-edit-actions">
                <button type="button" class="btn-tiny lib-edit-cancel">Cancel</button>
                <button type="button" class="rv-btn-primary lib-edit-save">Save Changes</button>
              </div>
            </div>
          `;
        }

        return `
          <div class="lib-card${item.pinned ? ' is-pinned' : ''}" data-lib-id="${escapeHtml(item.id)}">
            <div class="lib-card-main">
              <div class="lib-card-top">
                <span class="lib-kind-tag is-${escapeHtml(item.kind)}">${item.kind === 'game' ? 'Game' : 'FEN'}</span>
                <span class="lib-card-title">${escapeHtml(item.title)}</span>
                ${accHtml}
              </div>
              ${openingText ? `<div class="lib-card-opening">${escapeHtml(openingText)}</div>` : ''}
              ${item.note ? `<div class="lib-card-note">${escapeHtml(item.note)}</div>` : ''}
              <div class="lib-card-meta">${escapeHtml(metaBits)}</div>
            </div>
            <div class="lib-card-actions">
              <button type="button" class="rv-btn-primary lib-act-load" title="Load onto board">Load</button>
              <button type="button" class="btn-tiny lib-act-star${item.pinned ? ' is-starred' : ''}" title="${item.pinned ? 'Unpin favorite' : 'Star & pin to top'}">${item.pinned ? '★' : '☆'}</button>
              <button type="button" class="btn-tiny lib-act-edit" title="Rename or edit note">Edit</button>
              <button type="button" class="btn-tiny lib-act-del${isConfirmDel ? ' is-confirm' : ''}" title="Delete from library">${isConfirmDel ? 'Sure?' : 'Del'}</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // ---- Events ----

  function wireModalEvents() {
    const closeBtn = document.getElementById('lib-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', close);

    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) close();
    });

    // Save form
    const saveForm = document.getElementById('lib-save-form');
    if (saveForm) {
      saveForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const titleInp = document.getElementById('lib-title-input');
        const noteInp = document.getElementById('lib-note-input');
        const res = saveCurrent(titleInp ? titleInp.value : '', noteInp ? noteInp.value : '');
        if (!res.ok) {
          setStatus(res.error || 'Could not save game.', 'error');
          return;
        }
        if (noteInp) noteInp.value = '';
        setStatus(`Saved "${res.entry.title}" to your library!`, 'success');
        renderList();
      });
    }

    // Search
    const searchInp = document.getElementById('lib-search-input');
    if (searchInp) {
      searchInp.addEventListener('input', () => {
        searchQuery = searchInp.value;
        confirmDeleteId = null;
        renderList();
      });
    }

    // Filter pills
    modalEl.querySelectorAll('.lib-filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFilter = btn.dataset.libFilter || 'all';
        confirmDeleteId = null;
        modalEl.querySelectorAll('.lib-filter-btn').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
        });
        renderList();
      });
    });

    // Delegated card actions
    const listEl = document.getElementById('lib-list');
    if (listEl) {
      listEl.addEventListener('click', (e) => {
        const card = e.target.closest('.lib-card');
        if (!card) return;
        const id = card.dataset.libId;
        const entry = items.find((it) => it.id === id);
        if (!entry) return;

        // Edit Save / Cancel
        if (e.target.closest('.lib-edit-cancel')) {
          editingId = null;
          renderList();
          return;
        }

        if (e.target.closest('.lib-edit-save')) {
          const tInp = card.querySelector('.lib-edit-title');
          const nInp = card.querySelector('.lib-edit-note');
          const nextTitle = tInp ? tInp.value.trim() : '';
          if (nextTitle) entry.title = nextTitle;
          entry.note = nInp ? nInp.value.trim() : '';
          editingId = null;
          saveToStorage();
          setStatus('Updated entry.', 'success');
          renderList();
          return;
        }

        // Star / Pin
        if (e.target.closest('.lib-act-star')) {
          entry.pinned = !entry.pinned;
          confirmDeleteId = null;
          saveToStorage();
          renderList();
          return;
        }

        // Open Inline Edit
        if (e.target.closest('.lib-act-edit')) {
          editingId = id;
          confirmDeleteId = null;
          renderList();
          const tInp = listEl.querySelector(`.lib-card[data-lib-id="${CSS.escape(id)}"] .lib-edit-title`);
          if (tInp) tInp.focus();
          return;
        }

        // 2-Click Delete
        if (e.target.closest('.lib-act-del')) {
          if (confirmDeleteId !== id) {
            confirmDeleteId = id;
            renderList();
            return;
          }
          items = items.filter((it) => it.id !== id);
          confirmDeleteId = null;
          saveToStorage();
          setStatus(`Deleted "${entry.title}".`, 'info');
          renderList();
          return;
        }

        // Load onto Board (Load button or clicking card body when not editing)
        if (e.target.closest('.lib-act-load') || (!card.classList.contains('is-editing') && e.target.closest('.lib-card-main'))) {
          loadEntryIntoBoard(entry);
          close();
        }
      });
    }

    // Backup JSON
    const backupBtn = document.getElementById('lib-backup-btn');
    if (backupBtn) {
      backupBtn.addEventListener('click', () => {
        if (!items.length) {
          setStatus('Nothing to back up yet — save a game first.', 'info');
          return;
        }
        const payload = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), items }, null, 2);
        const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const d = new Date();
        const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const a = document.createElement('a');
        a.href = url;
        a.download = `Kiyos_Chess_Library_${stamp}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus(`Backed up ${items.length} item${items.length === 1 ? '' : 's'} to JSON.`, 'success');
      });
    }

    // Restore JSON
    const restoreBtn = document.getElementById('lib-restore-btn');
    const restoreFile = document.getElementById('lib-restore-file');
    if (restoreBtn && restoreFile) {
      restoreBtn.addEventListener('click', () => restoreFile.click());
      restoreFile.addEventListener('change', async () => {
        const file = restoreFile.files && restoreFile.files[0];
        restoreFile.value = '';
        if (!file) return;

        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const incoming = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.items) ? parsed.items : null);
          if (!incoming) {
            setStatus('Invalid library backup file.', 'error');
            return;
          }

          const existingIds = new Set(items.map((it) => it.id));
          let added = 0;
          for (const raw of incoming) {
            if (!raw || typeof raw !== 'object' || !raw.title) continue;
            const id = raw.id && !existingIds.has(raw.id)
              ? raw.id
              : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            existingIds.add(id);
            items.push({ ...raw, id });
            added++;
          }

          const saveRes = saveToStorage();
          if (!saveRes.ok) {
            setStatus(saveRes.error, 'error');
            return;
          }
          setStatus(`Restored ${added} saved item${added === 1 ? '' : 's'} from backup!`, 'success');
          renderList();
        } catch (_) {
          setStatus('Could not read JSON file — make sure it is a valid library backup.', 'error');
        }
      });
    }
  }

  // ---- Open / Close API ----

  function open(focusSave = false) {
    ensureModal();
    editingId = null;
    confirmDeleteId = null;
    setStatus('');
    prefillSaveForm();
    renderList();

    modalEl.hidden = false;
    modalEl.classList.add('is-open');
    document.body.classList.add('kiyo-modal-open');
    isOpen = true;

    if (focusSave) {
      setTimeout(() => {
        const inp = document.getElementById('lib-title-input');
        if (inp) {
          inp.focus();
          inp.select();
        }
      }, 30);
    }
  }

  function close() {
    if (!modalEl) return;
    isOpen = false;
    editingId = null;
    confirmDeleteId = null;
    modalEl.classList.remove('is-open');
    modalEl.hidden = true;
    document.body.classList.remove('kiyo-modal-open');
  }

  function boot() {
    items = loadFromStorage();
    updateCountBadge();

    document.querySelectorAll('#open-library-btn, [data-open-library]').forEach((btn) => {
      btn.addEventListener('click', () => open(false));
    });

    document.querySelectorAll('#btn-save-library, #rv-save-library-btn, [data-save-library]').forEach((btn) => {
      btn.addEventListener('click', () => open(true));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.KiyoLibrary = {
    open,
    close,
    saveCurrent,
    getAll: () => items.slice()
  };
})();
