/* ============================================================================
   Kiyo's Chess World — js/editor.js
   Phase 5.1: Interactive Board Setup Editor
     - Click or drag-paint pieces, right-click to erase, Move-hand tool
     - Smart King auto-move, Castling auto-sync & Stockfish-safe FEN validation
     - Launch straight into Stockfish Analysis or Play vs Bot
   Exposes: window.KiyoEditor
   ============================================================================ */

(function () {
  'use strict';

  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
  const PIECE_TYPES = ['k', 'q', 'r', 'b', 'n', 'p'];
  const BOARD_THEMES = ['theme-wood', 'theme-olive', 'theme-burgundy', 'theme-green', 'theme-charcoal'];
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const KINGS_ONLY_FEN = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';

  // Editor state
  let grid = createEmptyGrid(); // 8x8 array of null | { color: 'w'|'b', type: 'k'|'q'|'r'|'b'|'n'|'p' }
  let activeTool = 'wP';        // 'hand' | 'trash' | 'wK'..'bP'
  let sideToMove = 'w';
  let castling = { K: true, Q: true, k: true, q: true };
  let edFlipped = false;
  let isOpen = false;
  let isPainting = false;
  let paintAction = null;       // 'place' | 'erase'
  let lastPaintedKey = '';
  let handSelected = null;      // { r, c } when using hand tool
  let lastValidFen = START_FEN;
  let lastValidation = { ok: true, msg: 'Valid position', fen: START_FEN };

  let modalEl = null;

  // ---- Grid & FEN Helpers ----

  function createEmptyGrid() {
    return Array.from({ length: 8 }, () => Array(8).fill(null));
  }

  function loadFenIntoGrid(fen) {
    const trimmed = String(fen || '').trim();
    if (!trimmed) return false;
    const parts = trimmed.split(/\s+/);
    const ranks = parts[0].split('/');
    if (ranks.length !== 8) return false;

    const nextGrid = createEmptyGrid();
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (let i = 0; i < ranks[r].length; i++) {
        const ch = ranks[r][i];
        if (ch >= '1' && ch <= '8') {
          c += parseInt(ch, 10);
        } else if ('pnbrqkPNBRQK'.includes(ch)) {
          if (c > 7) return false;
          nextGrid[r][c] = {
            color: ch === ch.toUpperCase() ? 'w' : 'b',
            type: ch.toLowerCase()
          };
          c++;
        } else {
          return false;
        }
      }
      if (c !== 8) return false;
    }

    grid = nextGrid;
    sideToMove = parts[1] === 'b' ? 'b' : 'w';
    const cField = parts[2] || '-';
    castling = {
      K: cField.includes('K'),
      Q: cField.includes('Q'),
      k: cField.includes('k'),
      q: cField.includes('q')
    };
    handSelected = null;
    syncCastlingEligibility(false);
    return true;
  }

  function gridToPlacement() {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      let rowStr = '';
      for (let c = 0; c < 8; c++) {
        const p = grid[r][c];
        if (!p) {
          empty++;
        } else {
          if (empty > 0) {
            rowStr += String(empty);
            empty = 0;
          }
          rowStr += p.color === 'w' ? p.type.toUpperCase() : p.type;
        }
      }
      if (empty > 0) rowStr += String(empty);
      rows.push(rowStr);
    }
    return rows.join('/');
  }

  function getCastlingEligibility() {
    const isPiece = (r, c, color, type) =>
      Boolean(grid[r][c] && grid[r][c].color === color && grid[r][c].type === type);

    return {
      K: isPiece(7, 4, 'w', 'k') && isPiece(7, 7, 'w', 'r'),
      Q: isPiece(7, 4, 'w', 'k') && isPiece(7, 0, 'w', 'r'),
      k: isPiece(0, 4, 'b', 'k') && isPiece(0, 7, 'b', 'r'),
      q: isPiece(0, 4, 'b', 'k') && isPiece(0, 0, 'b', 'r')
    };
  }

  function syncCastlingEligibility(autoEnableEligible = false) {
    const elig = getCastlingEligibility();
    ['K', 'Q', 'k', 'q'].forEach((flag) => {
      if (!elig[flag]) {
        castling[flag] = false;
      } else if (autoEnableEligible) {
        castling[flag] = true;
      }
    });
    return elig;
  }

  function buildFen() {
    const placement = gridToPlacement();
    const elig = syncCastlingEligibility(false);
    let cStr = '';
    if (elig.K && castling.K) cStr += 'K';
    if (elig.Q && castling.Q) cStr += 'Q';
    if (elig.k && castling.k) cStr += 'k';
    if (elig.q && castling.q) cStr += 'q';
    if (!cStr) cStr = '-';
    return `${placement} ${sideToMove} ${cStr} - 0 1`;
  }

  function validateCurrentPosition() {
    let wKings = [];
    let bKings = [];
    let badPawn = false;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = grid[r][c];
        if (!p) continue;
        if (p.type === 'k') {
          if (p.color === 'w') wKings.push({ r, c });
          else bKings.push({ r, c });
        }
        if (p.type === 'p' && (r === 0 || r === 7)) {
          badPawn = true;
        }
      }
    }

    const fen = buildFen();

    if (wKings.length !== 1) {
      return { ok: false, msg: 'Place exactly 1 White King.', fen };
    }
    if (bKings.length !== 1) {
      return { ok: false, msg: 'Place exactly 1 Black King.', fen };
    }
    if (badPawn) {
      return { ok: false, msg: 'Pawns cannot sit on the 1st or 8th rank.', fen };
    }
    if (Math.abs(wKings[0].r - bKings[0].r) <= 1 && Math.abs(wKings[0].c - bKings[0].c) <= 1) {
      return { ok: false, msg: 'Kings cannot stand next to each other.', fen };
    }

    if (typeof window.Chess === 'function') {
      // Check legality via chess.js (matches KiyoBoard.loadFen exactly)
      try {
        const test = new window.Chess();
        test.load(fen);

        // Also ensure the side NOT to move isn't already in check (would crash Stockfish)
        const oppTurn = sideToMove === 'w' ? 'b' : 'w';
        const oppFen = `${gridToPlacement()} ${oppTurn} - - 0 1`;
        try {
          const oppCheckTest = new window.Chess();
          oppCheckTest.load(oppFen);
          const oppInCheck = oppCheckTest.inCheck ? oppCheckTest.inCheck() : oppCheckTest.isCheck();
          if (oppInCheck) {
            const oppName = oppTurn === 'w' ? 'White' : 'Black';
            return {
              ok: false,
              msg: `${oppName}'s king is already in check while it's ${sideToMove === 'w' ? 'White' : 'Black'}'s turn.`,
              fen
            };
          }
        } catch (_) {}

        if (test.isCheckmate()) {
          return { ok: true, msg: 'Valid position (already checkmate).', fen };
        }
        if (test.isStalemate()) {
          return { ok: true, msg: 'Valid position (stalemate).', fen };
        }
      } catch (err) {
        return { ok: false, msg: 'Illegal board setup — check kings and checks.', fen };
      }
    }

    return { ok: true, msg: 'Valid position — ready to analyze or play!', fen };
  }

  function getPieceHtml(color, type) {
    if (window.KiyoBoard && typeof window.KiyoBoard.getPieceSvg === 'function') {
      return window.KiyoBoard.getPieceSvg(color, type);
    }
    return `<span>${color === 'w' ? type.toUpperCase() : type}</span>`;
  }

  // ---- Editing Actions ----

  function placePieceAt(r, c, color, type) {
    // Auto-relocate existing king of same color so you never end up with 2 kings
    if (type === 'k') {
      for (let rr = 0; rr < 8; rr++) {
        for (let cc = 0; cc < 8; cc++) {
          const existing = grid[rr][cc];
          if (existing && existing.color === color && existing.type === 'k') {
            grid[rr][cc] = null;
          }
        }
      }
    }
    grid[r][c] = { color, type };
  }

  function applyToolOnSquare(r, c, isInitialClick) {
    if (activeTool === 'trash') {
      if (grid[r][c]) {
        grid[r][c] = null;
        return true;
      }
      return false;
    }

    if (activeTool === 'hand') {
      if (!isInitialClick) return false;
      if (!handSelected) {
        if (grid[r][c]) {
          handSelected = { r, c };
          return true;
        }
        return false;
      }

      if (handSelected.r === r && handSelected.c === c) {
        handSelected = null;
        return true;
      }

      const moving = grid[handSelected.r][handSelected.c];
      if (moving) {
        grid[handSelected.r][handSelected.c] = null;
        grid[r][c] = moving;
      }
      handSelected = null;
      return true;
    }

    // Piece placement tool (e.g. 'wN', 'bQ')
    const color = activeTool[0];
    const type = activeTool[1].toLowerCase();
    const cur = grid[r][c];

    if (isInitialClick) {
      if (cur && cur.color === color && cur.type === type) {
        grid[r][c] = null;
        paintAction = 'erase';
        return true;
      }
      placePieceAt(r, c, color, type);
      paintAction = 'place';
      return true;
    }

    if (paintAction === 'erase') {
      if (cur) {
        grid[r][c] = null;
        return true;
      }
      return false;
    }

    if (!cur || cur.color !== color || cur.type !== type) {
      placePieceAt(r, c, color, type);
      return true;
    }
    return false;
  }

  // ---- Modal DOM Creation ----

  function buildPaletteButtons(color) {
    return PIECE_TYPES.map((type) => {
      const code = color + type.toUpperCase();
      return `<button type="button" class="ed-tool-btn ed-piece-btn" data-ed-tool="${code}" title="${color === 'w' ? 'White' : 'Black'} ${type.toUpperCase()}">${getPieceHtml(color, type)}</button>`;
    }).join('');
  }

  function ensureModal() {
    if (modalEl) return modalEl;

    const backdrop = document.createElement('div');
    backdrop.id = 'editor-modal';
    backdrop.className = 'kiyo-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'editor-modal-title');
    backdrop.hidden = true;

    backdrop.innerHTML = `
      <div class="kiyo-modal-card ed-modal-card">
        <div class="kiyo-modal-header ed-modal-header">
          <div>
            <h2 id="editor-modal-title" class="kiyo-modal-title">Board Setup Editor</h2>
            <p class="kiyo-modal-subtitle">Click or drag to place pieces · Right-click any square to erase.</p>
          </div>
          <button type="button" id="ed-close-btn" class="kiyo-modal-close" aria-label="Close editor">×</button>
        </div>

        <div class="ed-body">
          <!-- Left: Interactive 8x8 Setup Board -->
          <div class="ed-board-col">
            <div class="ed-board-frame">
              <div id="ed-board" class="chessboard theme-wood ed-board" aria-label="Setup chessboard"></div>
            </div>

            <div class="ed-preset-row">
              <button type="button" id="ed-btn-start" class="btn-tiny">Starting Pos</button>
              <button type="button" id="ed-btn-kings" class="btn-tiny">Kings Only</button>
              <button type="button" id="ed-btn-clear" class="btn-tiny">Clear Board</button>
              <button type="button" id="ed-btn-flip" class="btn-tiny">⇅ Flip</button>
            </div>
          </div>

          <!-- Right: Piece Palette, Rules & Launch Actions -->
          <div class="ed-controls-col">
            <div class="ed-section">
              <div class="ed-section-label">Pieces &amp; Tools</div>
              <div class="ed-palette-row" id="ed-white-palette">${buildPaletteButtons('w')}</div>
              <div class="ed-palette-row" id="ed-black-palette">${buildPaletteButtons('b')}</div>
              <div class="ed-utility-tools">
                <button type="button" class="ed-tool-btn ed-util-btn" data-ed-tool="hand" title="Click a piece, then click destination to move it">✋ Move</button>
                <button type="button" class="ed-tool-btn ed-util-btn" data-ed-tool="trash" title="Click or drag squares to erase">🗑 Erase</button>
              </div>
            </div>

            <div class="ed-section">
              <div class="ed-section-label">Side to Move</div>
              <div class="ed-turn-toggle">
                <button type="button" class="ed-turn-btn" data-ed-turn="w">
                  <span class="kiyo-color-dot kiyo-dot-white"></span> White
                </button>
                <button type="button" class="ed-turn-btn" data-ed-turn="b">
                  <span class="kiyo-color-dot kiyo-dot-black"></span> Black
                </button>
              </div>
            </div>

            <div class="ed-section">
              <div class="ed-section-label">Castling Rights</div>
              <div class="ed-castling-grid">
                <label class="ed-castle-check"><input type="checkbox" id="ed-c-K" /> <span>White O-O</span></label>
                <label class="ed-castle-check"><input type="checkbox" id="ed-c-Q" /> <span>White O-O-O</span></label>
                <label class="ed-castle-check"><input type="checkbox" id="ed-c-k" /> <span>Black O-O</span></label>
                <label class="ed-castle-check"><input type="checkbox" id="ed-c-q" /> <span>Black O-O-O</span></label>
              </div>
            </div>

            <div class="ed-section">
              <div class="ed-section-label">Position FEN</div>
              <div class="ed-fen-row">
                <input type="text" id="ed-fen-input" class="ed-fen-input" spellcheck="false" aria-label="Editor FEN" />
                <button type="button" id="ed-fen-apply" class="btn-tiny" title="Load typed/pasted FEN into editor">Load</button>
              </div>
            </div>

            <div id="ed-validation-pill" class="ed-validation-pill" data-valid="true">Valid position</div>

            <div class="ed-launch-row">
              <button type="button" id="ed-launch-analyze" class="kiyo-btn-primary ed-launch-btn">Analyze Position</button>
              <button type="button" id="ed-launch-bot" class="kiyo-btn-secondary ed-launch-btn">Play vs Bot</button>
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

  // ---- Rendering ----

  function syncThemeWithMainBoard() {
    const mainBoard = document.getElementById('chessboard');
    const edBoard = document.getElementById('ed-board');
    if (!mainBoard || !edBoard) return;
    BOARD_THEMES.forEach((cls) => {
      edBoard.classList.toggle(cls, mainBoard.classList.contains(cls));
    });
  }

  function renderEditorBoard() {
    const boardEl = document.getElementById('ed-board');
    if (!boardEl) return;

    const ranksOrder = edFlipped ? [...RANKS].reverse() : RANKS;
    const filesOrder = edFlipped ? [...FILES].reverse() : FILES;
    const frag = document.createDocumentFragment();

    ranksOrder.forEach((rank, rIdx) => {
      filesOrder.forEach((file, fIdx) => {
        const origRow = 8 - parseInt(rank, 10);
        const origCol = FILES.indexOf(file);
        const isLight = (origRow + origCol) % 2 === 0;
        const piece = grid[origRow][origCol];

        const sq = document.createElement('div');
        sq.className = `square ed-sq ${isLight ? 'light' : 'dark'}`;
        sq.dataset.r = String(origRow);
        sq.dataset.c = String(origCol);

        if (handSelected && handSelected.r === origRow && handSelected.c === origCol) {
          sq.classList.add('selected');
        }

        if (fIdx === 0) {
          const rt = document.createElement('span');
          rt.className = 'coord-rank';
          rt.textContent = rank;
          sq.appendChild(rt);
        }
        if (rIdx === 7) {
          const ft = document.createElement('span');
          ft.className = 'coord-file';
          ft.textContent = file;
          sq.appendChild(ft);
        }

        if (piece) {
          sq.insertAdjacentHTML('beforeend', getPieceHtml(piece.color, piece.type));
        }

        frag.appendChild(sq);
      });
    });

    boardEl.innerHTML = '';
    boardEl.appendChild(frag);
  }

  function renderControls() {
    if (!modalEl) return;

    // Active tool highlight
    modalEl.querySelectorAll('[data-ed-tool]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.edTool === activeTool);
    });

    // Side to move highlight
    modalEl.querySelectorAll('[data-ed-turn]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.edTurn === sideToMove);
    });

    // Castling checkboxes
    const elig = syncCastlingEligibility(false);
    ['K', 'Q', 'k', 'q'].forEach((flag) => {
      const cb = document.getElementById(`ed-c-${flag}`);
      if (!cb) return;
      cb.disabled = !elig[flag];
      cb.checked = Boolean(elig[flag] && castling[flag]);
    });

    // Validation & FEN sync
    lastValidation = validateCurrentPosition();
    if (lastValidation.ok) lastValidFen = lastValidation.fen;

    const fenInput = document.getElementById('ed-fen-input');
    if (fenInput && document.activeElement !== fenInput) {
      fenInput.value = lastValidation.fen;
    }

    const pill = document.getElementById('ed-validation-pill');
    if (pill) {
      pill.dataset.valid = lastValidation.ok ? 'true' : 'false';
      pill.textContent = lastValidation.msg;
    }

    const analyzeBtn = document.getElementById('ed-launch-analyze');
    const botBtn = document.getElementById('ed-launch-bot');
    if (analyzeBtn) analyzeBtn.disabled = !lastValidation.ok;
    if (botBtn) botBtn.disabled = !lastValidation.ok;
  }

  function renderAll() {
    renderEditorBoard();
    renderControls();
  }

  // ---- Events ----

  function squareCoordsFromEvent(e) {
    const boardEl = document.getElementById('ed-board');
    if (!boardEl) return null;
    const rect = boardEl.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    ) {
      return null;
    }
    const col = Math.max(0, Math.min(7, Math.floor(((e.clientX - rect.left) / rect.width) * 8)));
    const row = Math.max(0, Math.min(7, Math.floor(((e.clientY - rect.top) / rect.height) * 8)));
    return {
      r: edFlipped ? 7 - row : row,
      c: edFlipped ? 7 - col : col
    };
  }

  function wireModalEvents() {
    const closeBtn = document.getElementById('ed-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', close);

    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) close();
    });

    // Tool buttons
    modalEl.querySelectorAll('[data-ed-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTool = btn.dataset.edTool;
        handSelected = null;
        renderAll();
      });
    });

    // Side to move
    modalEl.querySelectorAll('[data-ed-turn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sideToMove = btn.dataset.edTurn === 'b' ? 'b' : 'w';
        renderControls();
      });
    });

    // Castling checkboxes
    ['K', 'Q', 'k', 'q'].forEach((flag) => {
      const cb = document.getElementById(`ed-c-${flag}`);
      if (cb) {
        cb.addEventListener('change', () => {
          castling[flag] = cb.checked;
          renderControls();
        });
      }
    });

    // Presets
    const btnStart = document.getElementById('ed-btn-start');
    const btnKings = document.getElementById('ed-btn-kings');
    const btnClear = document.getElementById('ed-btn-clear');
    const btnFlip = document.getElementById('ed-btn-flip');

    if (btnStart) {
      btnStart.addEventListener('click', () => {
        loadFenIntoGrid(START_FEN);
        renderAll();
      });
    }
    if (btnKings) {
      btnKings.addEventListener('click', () => {
        loadFenIntoGrid(KINGS_ONLY_FEN);
        renderAll();
      });
    }
    if (btnClear) {
      btnClear.addEventListener('click', () => {
        grid = createEmptyGrid();
        castling = { K: false, Q: false, k: false, q: false };
        handSelected = null;
        renderAll();
      });
    }
    if (btnFlip) {
      btnFlip.addEventListener('click', () => {
        edFlipped = !edFlipped;
        renderEditorBoard();
      });
    }

    // FEN load input
    const fenInput = document.getElementById('ed-fen-input');
    const fenApply = document.getElementById('ed-fen-apply');
    const applyTypedFen = () => {
      if (!fenInput) return;
      const ok = loadFenIntoGrid(fenInput.value);
      if (!ok) {
        const pill = document.getElementById('ed-validation-pill');
        if (pill) {
          pill.dataset.valid = 'false';
          pill.textContent = 'Invalid FEN format — check piece ranks.';
        }
        return;
      }
      fenInput.blur();
      renderAll();
    };
    if (fenApply) fenApply.addEventListener('click', applyTypedFen);
    if (fenInput) {
      fenInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          applyTypedFen();
        }
      });
    }

    // Interactive Setup Board Pointer & Right-Click Erase
    const boardEl = document.getElementById('ed-board');
    if (boardEl) {
      boardEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
      });

      boardEl.addEventListener('pointerdown', (e) => {
        const coords = squareCoordsFromEvent(e);
        if (!coords) return;
        e.preventDefault();

        // Right-click always erases immediately
        if (e.button === 2) {
          isPainting = true;
          paintAction = 'erase';
          lastPaintedKey = `${coords.r},${coords.c}`;
          if (grid[coords.r][coords.c]) {
            grid[coords.r][coords.c] = null;
            handSelected = null;
            renderAll();
          }
          return;
        }

        if (e.button !== 0 && e.pointerType === 'mouse') return;

        isPainting = activeTool !== 'hand';
        lastPaintedKey = `${coords.r},${coords.c}`;
        const changed = applyToolOnSquare(coords.r, coords.c, true);
        if (changed) renderAll();
      });

      window.addEventListener('pointermove', (e) => {
        if (!isOpen || !isPainting) return;
        const coords = squareCoordsFromEvent(e);
        if (!coords) return;
        const key = `${coords.r},${coords.c}`;
        if (key === lastPaintedKey) return;
        lastPaintedKey = key;

        const changed = applyToolOnSquare(coords.r, coords.c, false);
        if (changed) renderAll();
      });

      const stopPaint = () => {
        isPainting = false;
        paintAction = null;
        lastPaintedKey = '';
      };
      window.addEventListener('pointerup', stopPaint);
      window.addEventListener('pointercancel', stopPaint);
    }

    // Launch Actions
    const analyzeBtn = document.getElementById('ed-launch-analyze');
    const botBtn = document.getElementById('ed-launch-bot');

    if (analyzeBtn) {
      analyzeBtn.addEventListener('click', () => {
        if (!lastValidation.ok) return;
        loadSetupIntoMainBoard(lastValidFen);
        close();
      });
    }

    if (botBtn) {
      botBtn.addEventListener('click', () => {
        if (!lastValidation.ok) return;
        loadSetupIntoMainBoard(lastValidFen);
        close();

        // Switch Practice & Play to Bot tab, select "Current Board", and start immediately
        const botTabBtn = document.querySelector('.tr-tab-btn[data-tr-tab="bot"]');
        if (botTabBtn) botTabBtn.click();
        const startSel = document.getElementById('bot-start-select');
        if (startSel) startSel.value = 'current';
        if (window.KiyoTrainer && typeof window.KiyoTrainer.startBotGame === 'function') {
          window.KiyoTrainer.startBotGame();
        }
      });
    }
  }

  function loadSetupIntoMainBoard(fen) {
    if (window.KiyoImport && typeof window.KiyoImport.loadFen === 'function') {
      window.KiyoImport.loadFen(fen);
    } else if (window.KiyoBoard && typeof window.KiyoBoard.loadFen === 'function') {
      window.KiyoBoard.loadFen(fen);
    }
  }

  // ---- Open / Close API ----

  function open(initialFen) {
    ensureModal();
    const sourceFen = initialFen || (window.KiyoBoard && window.KiyoBoard.getFen()) || START_FEN;
    loadFenIntoGrid(sourceFen);
    edFlipped = Boolean(window.KiyoBoard && window.KiyoBoard.isFlipped());
    syncThemeWithMainBoard();
    renderAll();

    modalEl.hidden = false;
    modalEl.classList.add('is-open');
    document.body.classList.add('kiyo-modal-open');
    isOpen = true;
  }

  function close() {
    if (!modalEl) return;
    isOpen = false;
    isPainting = false;
    modalEl.classList.remove('is-open');
    modalEl.hidden = true;
    document.body.classList.remove('kiyo-modal-open');
  }

  function wireTrigger() {
    document.querySelectorAll('#btn-edit-board, [data-open-editor]').forEach((btn) => {
      btn.addEventListener('click', () => open());
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireTrigger);
  } else {
    wireTrigger();
  }

  window.KiyoEditor = { open, close };
})();
