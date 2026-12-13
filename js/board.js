import { Chess } from '[https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm](https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm)';
window.Chess = Chess;

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const BOARD_THEMES = ['wood', 'olive', 'burgundy', 'green', 'charcoal'];

// Clean inline SVG Staunton-style pieces (soft warm ivory & dark espresso)
function pieceSVG(color, type) {
  const fill = color === 'w' ? '#f3e8d4' : '#2c211a';
  const stroke = color === 'w' ? '#38291f' : '#16100c';
  const detail = color === 'w' ? '#38291f' : '#dfd2be';

  const shapes = {
    p: `<path d="M22.5 9c-2.2 0-4 1.8-4 4 0 1.4.7 2.7 1.8 3.4-1.8 1-3 3-3 5.2 0 1.9.9 3.6 2.3 4.7-3 1.1-7.4 5.5-7.4 13.4h20.6c0-7.9-4.4-12.3-7.4-13.4 1.4-1.1 2.3-2.8 2.3-4.7 0-2.2-1.2-4.2-3-5.2 1.1-.7 1.8-2 1.8-3.4 0-2.2-1.8-4-4-4z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/>`,
    r: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/>
          <path d="M34 14l-3 3H14l-3-3"/>
          <path d="M31 17v12.5H14V17"/>
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
          <path d="M14 17h17M14 29.5h17" stroke="${detail}" stroke-width="1.2"/>
        </g>`,
    n: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/>
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.99-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.99 2.5-3c1 0 1 3 1 3"/>
          <circle cx="15" cy="15.5" r="1.2" fill="${detail}" stroke="none"/>
        </g>`,
    b: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 36c3.4-1 10.1.4 13.5-2 3.4 2.4 10.1 1 13.5 2 0 0 1.6.5 3 2-.7 1-1.6 1-3 .5-3.4-1-10.1.5-13.5-1-3.4 1.5-10.1 0-13.5 1-1.4.5-2.3.5-3-.5 1.4-1.5 3-2 3-2z"/>
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
          <circle cx="22.5" cy="8" r="2.5"/>
          <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" fill="none" stroke="${detail}" stroke-width="1.4"/>
        </g>`,
    q: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="6" cy="12" r="2.2"/><circle cx="14" cy="9" r="2.2"/>
          <circle cx="22.5" cy="8" r="2.2"/><circle cx="31" cy="9" r="2.2"/><circle cx="39" cy="12" r="2.2"/>
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/>
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/>
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="${detail}" stroke-width="1.3"/>
        </g>`,
    k: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22.5 11.6V6M20 8h5" fill="none"/>
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/>
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/>
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" fill="none" stroke="${detail}" stroke-width="1.3"/>
        </g>`
  };

  return `<svg viewBox="0 0 45 45" class="piece">${shapes[type]}</svg>`;
}

let lastNavSoundAt = 0;

function playSound(kind) {
  if (window.KiyoSound && typeof window.KiyoSound.play === 'function') {
    window.KiyoSound.play(kind);
  }
}

function playNavSound(kind) {
  const now = performance.now();
  if (now - lastNavSoundAt < 55) return;
  lastNavSoundAt = now;
  playSound(kind);
}

function getMoveSoundKind(move, game) {
  if (!move) return 'move';
  const isOver = game && (game.isCheckmate() || game.isDraw());
  const inCheck = game && (game.inCheck ? game.inCheck() : game.isCheck());
  const isCastle = Boolean(
    (move.flags && (move.flags.includes('k') || move.flags.includes('q'))) ||
    (move.san && move.san.startsWith('O-O'))
  );

  if (isOver) return 'gameEnd';
  if (inCheck) return 'check';
  if (move.promotion) return 'promote';
  if (isCastle) return 'castle';
  if (move.captured) return 'capture';
  return 'move';
}

// App State
const DEFAULT_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
let startFen = DEFAULT_FEN;
let moveHistory = [];
let currentPly = 0;
let flipped = false;
let selectedSquare = null;
let legalTargets = [];
let pendingPromotion = null;
let dragState = null;
let currentArrows = [];
let interactive = true;
let allowedColor = null;
let beforeMoveHook = null;
let navigationHook = null;
let hintSquare = null;
const positionListeners = [];

// O(1) Game & Square Element Caches (eliminates full-game replay lag)
let cachedGame = null;
let cachedFen = null;
const squareElMap = new Map();

// DOM Elements
const boardEl = document.getElementById('chessboard');
const arrowLayerEl = document.getElementById('arrow-layer');
const moveListEl = document.getElementById('move-list');
const statusPillEl = document.getElementById('status-pill');
const fenInputEl = document.getElementById('fen-input');
const promoModalEl = document.getElementById('promo-modal');
const promoChoicesEl = document.getElementById('promo-choices');

// Add Cozy Dark / Soft Beige toggle to top bar automatically
const topbarActions = document.querySelector('.topbar-actions');
if (topbarActions && !document.getElementById('btn-appearance')) {
  const modeBtn = document.createElement('button');
  modeBtn.id = 'btn-appearance';
  modeBtn.className = 'btn-soft';
  modeBtn.title = 'Switch between Soft Beige and Cozy Dark Espresso';

  const applyMode = (isDark) => {
    document.body.classList.toggle('theme-dark', isDark);
    modeBtn.textContent = isDark ? '☀ Soft Beige' : '☕ Cozy Dark';
    try { localStorage.setItem('kiyo-theme', isDark ? 'dark' : 'beige'); } catch (_) {}
  };

  let savedDark = false;
  try { savedDark = localStorage.getItem('kiyo-theme') === 'dark'; } catch (_) {}
  applyMode(savedDark);

  modeBtn.addEventListener('click', () => {
    applyMode(!document.body.classList.contains('theme-dark'));
  });
  topbarActions.prepend(modeBtn);
}

// Sync & persist board color palette
const boardThemeSelect = document.getElementById('board-theme');
function applyBoardTheme(themeName) {
  const safe = BOARD_THEMES.includes(themeName) ? themeName : 'wood';
  BOARD_THEMES.forEach((t) => boardEl.classList.remove(`theme-${t}`));
  boardEl.classList.add(`theme-${safe}`);
  if (boardThemeSelect && boardThemeSelect.value !== safe) {
    boardThemeSelect.value = safe;
  }
  try { localStorage.setItem('kiyo-board-theme', safe); } catch (_) {}
}

if (boardThemeSelect) {
  let savedBoardTheme = 'wood';
  try { savedBoardTheme = localStorage.getItem('kiyo-board-theme') || 'wood'; } catch (_) {}
  applyBoardTheme(savedBoardTheme);

  boardThemeSelect.addEventListener('change', (e) => {
    applyBoardTheme(e.target.value);
  });
}

// Sync sound button label with saved preference
const soundBtn = document.getElementById('btn-sound');
if (soundBtn && window.KiyoSound) {
  soundBtn.textContent = window.KiyoSound.isEnabled() ? '🔊 Sound' : '🔇 Muted';
}

function invalidateGameCache() {
  cachedGame = null;
  cachedFen = null;
}

function buildChessAt(ply) {
  const c = new Chess(startFen);
  for (let i = 0; i < ply; i++) {
    c.move({
      from: moveHistory[i].from,
      to: moveHistory[i].to,
      promotion: moveHistory[i].promotion
    });
  }
  return c;
}

function getCurrentGame() {
  if (!cachedGame) {
    cachedGame = buildChessAt(currentPly);
    cachedFen = cachedGame.fen();
  }
  return cachedGame;
}

function getCurrentFen() {
  if (!cachedFen) {
    cachedFen = getCurrentGame().fen();
  }
  return cachedFen;
}

function notifyPositionChange(reason = 'update') {
  const game = getCurrentGame();
  const payload = {
    fen: getCurrentFen(),
    ply: currentPly,
    totalPlies: moveHistory.length,
    turn: game.turn(),
    flipped,
    history: [...moveHistory],
    reason
  };
  positionListeners.forEach((cb) => cb(payload));
}

function clearSelection() {
  selectedSquare = null;
  legalTargets = [];
}

function squareFromPoint(clientX, clientY, rectOverride) {
  const rect = rectOverride || boardEl.getBoundingClientRect();
  if (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  ) {
    return null;
  }
  const col = Math.max(0, Math.min(7, Math.floor(((clientX - rect.left) / rect.width) * 8)));
  const row = Math.max(0, Math.min(7, Math.floor(((clientY - rect.top) / rect.height) * 8)));
  const file = flipped ? FILES[7 - col] : FILES[col];
  const rank = flipped ? RANKS[7 - row] : RANKS[row];
  return `${file}${rank}`;
}

function updateSelectionHighlights() {
  const targetSet = new Set(legalTargets.map((m) => m.to));
  squareElMap.forEach((sqEl, sqName) => {
    sqEl.classList.toggle('selected', sqName === selectedSquare);

    const oldInd = sqEl.querySelector('.legal-dot, .legal-ring');
    if (oldInd) oldInd.remove();

    if (targetSet.has(sqName)) {
      const hasPiece = Boolean(sqEl.querySelector('.piece'));
      const ind = document.createElement('div');
      ind.className = hasPiece ? 'legal-ring' : 'legal-dot';
      sqEl.appendChild(ind);
    }
  });
}

function syncTurnCursorsInPlace() {
  const game = getCurrentGame();
  const board = game.board();
  const turn = game.turn();
  const canDragTurn = interactive && (!allowedColor || allowedColor === turn);

  squareElMap.forEach((sqEl, sqName) => {
    const origCol = FILES.indexOf(sqName[0]);
    const origRow = 8 - parseInt(sqName[1], 10);
    const piece = board[origRow][origCol];
    sqEl.classList.toggle('has-turn-piece', Boolean(canDragTurn && piece && piece.color === turn));
  });
}

function renderBoard() {
  const game = getCurrentGame();
  const board = game.board();
  const lastMove = currentPly > 0 ? moveHistory[currentPly - 1] : null;
  const inCheck = game.inCheck ? game.inCheck() : game.isCheck();
  const turn = game.turn();
  const canDragTurn = interactive && (!allowedColor || allowedColor === turn);

  const ranksOrder = flipped ? [...RANKS].reverse() : RANKS;
  const filesOrder = flipped ? [...FILES].reverse() : FILES;

  const frag = document.createDocumentFragment();
  squareElMap.clear();

  ranksOrder.forEach((rank, rIdx) => {
    filesOrder.forEach((file, fIdx) => {
      const sqName = `${file}${rank}`;
      const origRow = 8 - parseInt(rank, 10);
      const origCol = FILES.indexOf(file);
      const piece = board[origRow][origCol];

      const sqEl = document.createElement('div');
      const isLight = (origRow + origCol) % 2 === 0;
      sqEl.className = `square ${isLight ? 'light' : 'dark'}`;
      sqEl.dataset.square = sqName;

      if (canDragTurn && piece && piece.color === turn) {
        sqEl.classList.add('has-turn-piece');
      }
      if (lastMove && (lastMove.from === sqName || lastMove.to === sqName)) {
        sqEl.classList.add('last-move');
      }
      if (selectedSquare === sqName) {
        sqEl.classList.add('selected');
      }
      if (hintSquare === sqName) {
        sqEl.classList.add('hint-square');
      }
      if (inCheck && piece && piece.type === 'k' && piece.color === turn) {
        sqEl.classList.add('in-check');
      }

      if (fIdx === 0) {
        const rankTag = document.createElement('span');
        rankTag.className = 'coord-rank';
        rankTag.textContent = rank;
        sqEl.appendChild(rankTag);
      }
      if (rIdx === 7) {
        const fileTag = document.createElement('span');
        fileTag.className = 'coord-file';
        fileTag.textContent = file;
        sqEl.appendChild(fileTag);
      }

      const isTarget = legalTargets.some((m) => m.to === sqName);
      if (isTarget) {
        const indicator = document.createElement('div');
        indicator.className = piece ? 'legal-ring' : 'legal-dot';
        sqEl.appendChild(indicator);
      }

      if (piece) {
        sqEl.insertAdjacentHTML('beforeend', pieceSVG(piece.color, piece.type));
      }

      squareElMap.set(sqName, sqEl);
      frag.appendChild(sqEl);
    });
  });

  boardEl.innerHTML = '';
  boardEl.appendChild(frag);

  renderMoveList();
  updateStatusAndFen(game);
  if (currentArrows.length) setArrows(currentArrows);
}

// Unified Smooth GPU-Accelerated Pointer Drag + Click-to-Move
boardEl.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (!promoModalEl.classList.contains('hidden')) return;
  if (!interactive) return;

  const boardRect = boardEl.getBoundingClientRect();
  const sqName = squareFromPoint(e.clientX, e.clientY, boardRect);
  if (!sqName) return;

  e.preventDefault();
  const game = getCurrentGame();
  if (allowedColor && game.turn() !== allowedColor) return;

  if (selectedSquare && legalTargets.some((m) => m.to === sqName)) {
    attemptMove(selectedSquare, sqName);
    return;
  }

  const piece = game.get(sqName);
  if (piece && piece.color === game.turn()) {
    const wasAlreadySelected = selectedSquare === sqName;
    selectedSquare = sqName;
    legalTargets = game.moves({ square: sqName, verbose: true });
    updateSelectionHighlights();

    const sqEl = squareElMap.get(sqName);
    const sqSize = boardRect.width / 8;
    const sourcePieceEl = sqEl ? sqEl.querySelector('.piece') : null;
    if (sourcePieceEl) sourcePieceEl.style.opacity = '0.25';

    const ghostEl = document.createElement('div');
    ghostEl.className = 'drag-ghost';
    ghostEl.style.width = `${sqSize}px`;
    ghostEl.style.height = `${sqSize}px`;
    ghostEl.style.left = '0px';
    ghostEl.style.top = '0px';
    ghostEl.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%) scale(1.1)`;
    ghostEl.innerHTML = pieceSVG(piece.color, piece.type);
    document.body.appendChild(ghostEl);

    dragState = {
      fromSq: sqName,
      boardRect,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      ghostEl,
      sourcePieceEl,
      wasAlreadySelected,
      hoveredEl: null
    };
  } else {
    clearSelection();
    updateSelectionHighlights();
  }
});

window.addEventListener('pointermove', (e) => {
  if (!dragState) return;
  dragState.ghostEl.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%) scale(1.1)`;

  if (!dragState.moved && Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) > 6) {
    dragState.moved = true;
  }

  const hoverSq = squareFromPoint(e.clientX, e.clientY, dragState.boardRect);
  const nextHoverEl = hoverSq ? squareElMap.get(hoverSq) || null : null;
  if (dragState.hoveredEl !== nextHoverEl) {
    if (dragState.hoveredEl) dragState.hoveredEl.classList.remove('drag-over');
    if (nextHoverEl && hoverSq !== dragState.fromSq) nextHoverEl.classList.add('drag-over');
    dragState.hoveredEl = nextHoverEl;
  }
});

function finishDrag(e) {
  if (!dragState) return;
  const { fromSq, boardRect, moved, ghostEl, sourcePieceEl, wasAlreadySelected, hoveredEl } = dragState;
  dragState = null;

  ghostEl.remove();
  if (sourcePieceEl) sourcePieceEl.style.opacity = '';
  if (hoveredEl) hoveredEl.classList.remove('drag-over');

  const targetSq = e ? squareFromPoint(e.clientX, e.clientY, boardRect) : null;

  if (targetSq && targetSq !== fromSq) {
    if (legalTargets.some((m) => m.to === targetSq)) {
      attemptMove(fromSq, targetSq);
    } else {
      clearSelection();
      updateSelectionHighlights();
    }
  } else if (!moved && wasAlreadySelected) {
    clearSelection();
    updateSelectionHighlights();
  } else if (!targetSq) {
    clearSelection();
    updateSelectionHighlights();
  }
}

window.addEventListener('pointerup', finishDrag);
window.addEventListener('pointercancel', () => finishDrag(null));

function attemptMove(from, to) {
  const game = getCurrentGame();
  const matching = game.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (matching.length === 0) {
    clearSelection();
    updateSelectionHighlights();
    return;
  }

  if (matching.some((m) => m.promotion)) {
    pendingPromotion = { from, to, color: game.turn() };
    openPromotionModal(game.turn());
    return;
  }

  executeMove(from, to, undefined);
}

function openPromotionModal(color) {
  promoChoicesEl.innerHTML = '';
  ['q', 'r', 'b', 'n'].forEach((type) => {
    const btn = document.createElement('button');
    btn.className = 'promo-btn';
    btn.innerHTML = pieceSVG(color, type);
    btn.addEventListener('click', () => {
      promoModalEl.classList.add('hidden');
      if (pendingPromotion) {
        const { from, to } = pendingPromotion;
        pendingPromotion = null;
        executeMove(from, to, type);
      }
    });
    promoChoicesEl.appendChild(btn);
  });
  promoModalEl.classList.remove('hidden');
}

function executeMove(from, to, promotion, opts = {}) {
  const game = getCurrentGame();
  const fenBefore = getCurrentFen();

  if (beforeMoveHook && !opts.silentHook) {
    const allow = beforeMoveHook({ from, to, promotion, fenBefore });
    if (allow === false) {
      clearSelection();
      updateSelectionHighlights();
      return null;
    }
  }

  let move = null;
  try {
    move = game.move({ from, to, promotion });
  } catch (_) {
    move = null;
  }
  if (!move) return null;

  cachedFen = game.fen();

  if (currentPly < moveHistory.length) {
    moveHistory = moveHistory.slice(0, currentPly);
  }
  moveHistory.push(move);
  currentPly = moveHistory.length;
  clearSelection();
  setArrows([]);

  playSound(getMoveSoundKind(move, game));

  renderBoard();
  notifyPositionChange('move');
  return move;
}

function renderMoveList() {
  if (moveHistory.length === 0) {
    moveListEl.innerHTML = '<p class="empty-hint">Play a move on the board to begin.</p>';
    return;
  }

  const frag = document.createDocumentFragment();
  for (let i = 0; i < moveHistory.length; i += 2) {
    const row = document.createElement('div');
    row.className = 'move-row';

    const num = document.createElement('span');
    num.className = 'move-num';
    num.textContent = `${i / 2 + 1}.`;
    row.appendChild(num);

    const wBtn = document.createElement('button');
    wBtn.className = `move-chip ${currentPly === i + 1 ? 'active' : ''}`;
    wBtn.textContent = moveHistory[i].san;
    wBtn.addEventListener('click', () => goToPly(i + 1));
    row.appendChild(wBtn);

    if (moveHistory[i + 1]) {
      const bBtn = document.createElement('button');
      bBtn.className = `move-chip ${currentPly === i + 2 ? 'active' : ''}`;
      bBtn.textContent = moveHistory[i + 1].san;
      bBtn.addEventListener('click', () => goToPly(i + 2));
      row.appendChild(bBtn);
    }

    frag.appendChild(row);
  }

  moveListEl.innerHTML = '';
  moveListEl.appendChild(frag);

  // Scroll strictly inside #move-list so the main page never jumps
  const activeChip = moveListEl.querySelector('.move-chip.active');
  if (activeChip) {
    const listRect = moveListEl.getBoundingClientRect();
    const chipRect = activeChip.getBoundingClientRect();
    if (chipRect.top < listRect.top) {
      moveListEl.scrollTop -= (listRect.top - chipRect.top) + 6;
    } else if (chipRect.bottom > listRect.bottom) {
      moveListEl.scrollTop += (chipRect.bottom - listRect.bottom) + 6;
    }
  }
}

function updateStatusAndFen(game) {
  fenInputEl.value = getCurrentFen();
  const side = game.turn() === 'w' ? 'White' : 'Black';

  if (game.isCheckmate()) {
    const winner = game.turn() === 'w' ? 'Black' : 'White';
    statusPillEl.textContent = `Checkmate — ${winner} wins`;
  } else if (game.isStalemate()) {
    statusPillEl.textContent = 'Draw by stalemate';
  } else if (game.isThreefoldRepetition()) {
    statusPillEl.textContent = 'Draw by repetition';
  } else if (game.isInsufficientMaterial()) {
    statusPillEl.textContent = 'Draw — insufficient material';
  } else if (game.isDraw()) {
    statusPillEl.textContent = 'Draw';
  } else if (game.inCheck ? game.inCheck() : game.isCheck()) {
    statusPillEl.textContent = `${side} to move — Check!`;
  } else {
    statusPillEl.textContent = `${side} to move`;
  }
}

function goToPly(ply, opts = {}) {
  const clamped = Math.max(0, Math.min(moveHistory.length, ply));
  if (clamped === currentPly) return;

  const prevPly = currentPly;

  if (cachedGame && clamped === currentPly + 1) {
    const m = moveHistory[currentPly];
    cachedGame.move({ from: m.from, to: m.to, promotion: m.promotion });
    cachedFen = cachedGame.fen();
  } else if (cachedGame && clamped === currentPly - 1) {
    cachedGame.undo();
    cachedFen = cachedGame.fen();
  } else {
    invalidateGameCache();
  }

  currentPly = clamped;
  clearSelection();
  setArrows([]);

  if (!opts.silent) {
    if (clamped > prevPly) {
      const m = moveHistory[clamped - 1];
      playNavSound(getMoveSoundKind(m, getCurrentGame()));
    } else {
      playNavSound('move');
    }
  }

  renderBoard();
  notifyPositionChange('navigate');
}

function navigate(action) {
  if (navigationHook) {
    const handled = navigationHook(action);
    if (handled === true) return;
  }

  if (action === 'first') goToPly(0);
  else if (action === 'prev') goToPly(currentPly - 1);
  else if (action === 'next') goToPly(currentPly + 1);
  else if (action === 'last') goToPly(moveHistory.length);
}

function resetBoard() {
  startFen = DEFAULT_FEN;
  moveHistory = [];
  currentPly = 0;
  hintSquare = null;
  invalidateGameCache();
  clearSelection();
  setArrows([]);
  renderBoard();
  notifyPositionChange('reset');
}

function undoMove() {
  if (currentPly === 0) return false;
  moveHistory = moveHistory.slice(0, currentPly - 1);
  currentPly = moveHistory.length;
  invalidateGameCache();
  clearSelection();
  setArrows([]);
  playNavSound('move');
  renderBoard();
  notifyPositionChange('undo');
  return true;
}

function exportPgn() {
  const full = buildChessAt(moveHistory.length);
  return full.pgn();
}

// SVG Arrow Renderer
function squareCenter(sq) {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = 8 - parseInt(sq[1], 10);
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? 7 - rankIdx : rankIdx;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

function setArrows(arrows = []) {
  currentArrows = arrows;
  if (!arrows.length) {
    if (arrowLayerEl.innerHTML !== '') arrowLayerEl.innerHTML = '';
    return;
  }

  const defs = `<defs>${arrows
    .map(
      (a, idx) =>
        `<marker id="ah-${idx}" markerWidth="4" markerHeight="4" refX="2.4" refY="2" orient="auto">
          <path d="M0,0.4 L3.2,2 L0,3.6 z" fill="${a.color || '#6e8c4a'}" />
        </marker>`
    )
    .join('')}</defs>`;

  const shapes = arrows
    .map((a, idx) => {
      const p1 = squareCenter(a.from);
      const p2 = squareCenter(a.to);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (!len) return '';

      const ux = dx / len;
      const uy = dy / len;
      const x1 = p1.x + ux * 16;
      const y1 = p1.y + uy * 16;
      const x2 = p2.x - ux * 22;
      const y2 = p2.y - uy * 22;
      const color = a.color || '#6e8c4a';
      const opacity = a.opacity != null ? a.opacity : 0.85;

      let badge = '';
      if (a.label) {
        const bx = p1.x + dx * 0.5;
        const by = p1.y + dy * 0.5;
        badge = `
          <g opacity="${Math.min(1, opacity + 0.12)}">
            <circle cx="${bx}" cy="${by}" r="14" fill="${color}" stroke="#fffaf3" stroke-width="2.5" />
            <text x="${bx}" y="${by + 5}" text-anchor="middle" fill="#fffaf3" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, system-ui, sans-serif">${a.label}</text>
          </g>`;
      }

      return `
        <g>
          <g opacity="${opacity}">
            <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
              stroke="${color}" stroke-width="13" stroke-linecap="round"
              marker-end="url(#ah-${idx})" />
          </g>
          ${badge}
        </g>`;
    })
    .join('');

  arrowLayerEl.innerHTML = defs + shapes;
}

// Button & Keyboard Wiring
document.getElementById('btn-first').addEventListener('click', () => navigate('first'));
document.getElementById('btn-prev').addEventListener('click', () => navigate('prev'));
document.getElementById('btn-next').addEventListener('click', () => navigate('next'));
document.getElementById('btn-last').addEventListener('click', () => navigate('last'));

document.getElementById('btn-flip').addEventListener('click', () => {
  flipped = !flipped;
  renderBoard();
  notifyPositionChange('flip');
});

document.getElementById('btn-reset').addEventListener('click', resetBoard);

if (soundBtn) {
  soundBtn.addEventListener('click', () => {
    const next = window.KiyoSound ? !window.KiyoSound.isEnabled() : false;
    if (window.KiyoSound) window.KiyoSound.setEnabled(next);
    soundBtn.textContent = next ? '🔊 Sound' : '🔇 Muted';
    if (next) playSound('move');
  });
}

document.getElementById('btn-copy-fen').addEventListener('click', async (e) => {
  try {
    await navigator.clipboard.writeText(fenInputEl.value);
    const old = e.target.textContent;
    e.target.textContent = 'Copied!';
    setTimeout(() => (e.target.textContent = old), 1200);
  } catch (_) {}
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
  if (e.key === 'ArrowLeft') navigate('prev');
  if (e.key === 'ArrowRight') navigate('next');
  if (e.key === 'Home') navigate('first');
  if (e.key === 'End') navigate('last');
  if (e.key.toLowerCase() === 'f') {
    flipped = !flipped;
    renderBoard();
    notifyPositionChange('flip');
  }
});

// Global API
window.KiyoBoard = {
  getFen: getCurrentFen,
  getStartFen: () => startFen,
  getHistory: () => [...moveHistory],
  getPly: () => currentPly,
  isFlipped: () => flipped,
  setFlipped: (val) => {
    const next = Boolean(val);
    if (next === flipped) return;
    flipped = next;
    renderBoard();
    notifyPositionChange('flip');
  },
  goToPly,
  resetBoard,
  makeMove: (from, to, promotion, opts) => executeMove(from, to, promotion, opts),
  undo: undoMove,
  exportPgn,
  setArrows,
  setInteractive: (enabled, color = null) => {
    interactive = Boolean(enabled);
    allowedColor = color || null;
    if (selectedSquare) {
      clearSelection();
      updateSelectionHighlights();
    }
    syncTurnCursorsInPlace();
  },
  setBeforeMoveHook: (fn) => {
    beforeMoveHook = typeof fn === 'function' ? fn : null;
  },
  setNavigationHook: (fn) => {
    navigationHook = typeof fn === 'function' ? fn : null;
  },
  setHintSquare: (sq) => {
    const next = sq || null;
    if (hintSquare && squareElMap.has(hintSquare)) {
      squareElMap.get(hintSquare).classList.remove('hint-square');
    }
    hintSquare = next;
    if (hintSquare && squareElMap.has(hintSquare)) {
      squareElMap.get(hintSquare).classList.add('hint-square');
    }
  },
  onPositionChange: (cb) => positionListeners.push(cb),
  loadFen: (fen) => {
    const test = new Chess();
    try {
      test.load(fen);
    } catch (_) {
      return false;
    }
    startFen = fen;
    moveHistory = [];
    currentPly = 0;
    hintSquare = null;
    invalidateGameCache();
    clearSelection();
    setArrows([]);
    renderBoard();
    notifyPositionChange('load');
    return true;
  },
  loadPgn: (pgn) => {
    const temp = new Chess();
    try {
      temp.loadPgn(pgn);
    } catch (_) {
      return false;
    }
    startFen = DEFAULT_FEN;
    moveHistory = temp.history({ verbose: true });
    currentPly = moveHistory.length;
    hintSquare = null;
    invalidateGameCache();
    clearSelection();
    setArrows([]);
    renderBoard();
    notifyPositionChange('load');
    return true;
  }
};

// Initial Render
renderBoard();
