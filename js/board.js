import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm';
window.Chess = Chess;

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const BOARD_THEMES = ['wood', 'olive', 'burgundy', 'green', 'charcoal', 'oak', 'deepslate', 'obsidian'];
const MAX_PREMOVE_QUEUE = 12;

// Matte color-coded right-click annotation palettes
const USER_DRAW_COLORS = {
  default: { arrow: '#d9822b', hl: 'rgba(217, 130, 43, 0.48)' }, // Right-click: Warm Amber
  red:     { arrow: '#d93b3b', hl: 'rgba(217, 59, 59, 0.48)'  }, // Shift + Right-click: Crimson
  green:   { arrow: '#44a348', hl: 'rgba(68, 163, 72, 0.48)'  }, // Alt + Right-click: Sage Green
  blue:    { arrow: '#3b82d6', hl: 'rgba(59, 130, 214, 0.48)' }  // Ctrl + Right-click: Slate Blue
};

// Cached inline SVG Staunton-style pieces (built once per piece type)
const pieceSvgCache = Object.create(null);

function pieceSVG(color, type) {
  const key = color + type;
  if (pieceSvgCache[key]) return pieceSvgCache[key];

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

  pieceSvgCache[key] = `<svg viewBox="0 0 45 45" class="piece">${shapes[type]}</svg>`;
  return pieceSvgCache[key];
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
let rightDragState = null;
let currentArrows = [];
let userArrows = [];
let previewUserArrow = null;
const userHighlights = new Map();
let interactive = true;
let allowedColor = null;
let premoveEnabled = false;
let premoveQueue = []; // FIFO array of { from, to, promotion? }
let beforeMoveHook = null;
let navigationHook = null;
let lockedBoardClickHook = null;
let statusOverrideText = null;
let statusOverrideClick = null;
let hintSquare = null;
const positionListeners = [];

// O(1) Game, Grid, Move-List & Notification Caches
let cachedGame = null;
let cachedFen = null;
let builtFlipped = null;
const squareElMap = new Map();
let renderedSans = [];
let renderedChips = [];
let activeChipIndex = -1;
let scrollRaf = 0;

let pendingNotifyReasons = [];
let notifyRaf = 0;
let notifyTimer = 0;

// DOM Elements
const boardEl = document.getElementById('chessboard');
const arrowLayerEl = document.getElementById('arrow-layer');
const moveListEl = document.getElementById('move-list');
const statusPillEl = document.getElementById('status-pill');
const fenInputEl = document.getElementById('fen-input');
const promoModalEl = document.getElementById('promo-modal');
const promoChoicesEl = document.getElementById('promo-choices');

if (statusPillEl) {
  statusPillEl.addEventListener('click', () => {
    if (typeof statusOverrideClick === 'function') {
      statusOverrideClick();
    }
  });
}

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

function getLiveFen() {
  if (currentPly === moveHistory.length) {
    return getCurrentFen();
  }
  return buildChessAt(moveHistory.length).fen();
}

function fenCoreKey(fen) {
  return String(fen || '').trim().split(/\s+/).slice(0, 4).join(' ');
}

function cancelPendingNotify() {
  if (notifyRaf) {
    cancelAnimationFrame(notifyRaf);
    notifyRaf = 0;
  }
  if (notifyTimer) {
    clearTimeout(notifyTimer);
    notifyTimer = 0;
  }
  pendingNotifyReasons = [];
}

function emitPositionChangeNow(reason) {
  const game = getCurrentGame();
  const payload = {
    fen: getCurrentFen(),
    liveFen: getLiveFen(),
    ply: currentPly,
    totalPlies: moveHistory.length,
    turn: game.turn(),
    flipped,
    history: [...moveHistory],
    reason
  };
  positionListeners.forEach((cb) => cb(payload));
}

function notifyPositionChange(reason = 'update', immediate = false) {
  if (immediate) {
    cancelPendingNotify();
    emitPositionChangeNow(reason);
    return;
  }

  if (pendingNotifyReasons[pendingNotifyReasons.length - 1] !== reason) {
    pendingNotifyReasons.push(reason);
  }
  if (notifyRaf || notifyTimer) return;

  notifyRaf = requestAnimationFrame(() => {
    notifyRaf = 0;
    notifyTimer = setTimeout(() => {
      notifyTimer = 0;
      const batch = pendingNotifyReasons.slice();
      pendingNotifyReasons = [];
      for (let i = 0; i < batch.length; i++) {
        emitPositionChangeNow(batch[i]);
      }
    }, 0);
  });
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

// ---- Multi-Premove Queue & Virtual Board Projection ----

function isPremovePhase(game) {
  return Boolean(
    premoveEnabled &&
    allowedColor &&
    game &&
    game.turn() !== allowedColor &&
    !game.isGameOver()
  );
}

// Simulates all queued premoves in order so you can chain moves with the same or different pieces
function getProjectedBoard(game) {
  const map = new Map();
  const board = game.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p) {
        map.set(`${FILES[c]}${8 - r}`, { color: p.color, type: p.type });
      }
    }
  }

  for (let i = 0; i < premoveQueue.length; i++) {
    const pm = premoveQueue[i];
    const moving = map.get(pm.from);
    if (!moving) continue;

    map.delete(pm.from);

    // Handle castling rook projection when king premoves 2 squares
    if (moving.type === 'k') {
      if (pm.from === 'e1' && pm.to === 'g1' && map.get('h1')?.type === 'r') {
        map.set('f1', map.get('h1'));
        map.delete('h1');
      } else if (pm.from === 'e1' && pm.to === 'c1' && map.get('a1')?.type === 'r') {
        map.set('d1', map.get('a1'));
        map.delete('a1');
      } else if (pm.from === 'e8' && pm.to === 'g8' && map.get('h8')?.type === 'r') {
        map.set('f8', map.get('h8'));
        map.delete('h8');
      } else if (pm.from === 'e8' && pm.to === 'c8' && map.get('a8')?.type === 'r') {
        map.set('d8', map.get('a8'));
        map.delete('a8');
      }
    }

    const landed = pm.promotion
      ? { color: moving.color, type: pm.promotion }
      : { color: moving.color, type: moving.type };

    map.set(pm.to, landed);
  }

  return map;
}

function getPremoveTargets(projectedBoard, fromSq, color) {
  const piece = projectedBoard.get(fromSq);
  if (!piece || piece.color !== color) return [];

  const f0 = FILES.indexOf(fromSq[0]);
  const r0 = parseInt(fromSq[1], 10);
  const targets = [];

  const pushSq = (f, r, promo) => {
    if (f < 0 || f > 7 || r < 1 || r > 8) return;
    if (f === f0 && r === r0) return;
    const to = `${FILES[f]}${r}`;
    targets.push({ from: fromSq, to, promotion: promo });
  };

  const pushRay = (df, dr) => {
    let f = f0 + df;
    let r = r0 + dr;
    while (f >= 0 && f <= 7 && r >= 1 && r <= 8) {
      pushSq(f, r);
      f += df;
      r += dr;
    }
  };

  switch (piece.type) {
    case 'p': {
      const dir = color === 'w' ? 1 : -1;
      const startRank = color === 'w' ? 2 : 7;
      const promoRank = color === 'w' ? 8 : 1;
      const nextR = r0 + dir;
      const promo = nextR === promoRank ? 'q' : undefined;
      pushSq(f0, nextR, promo);
      pushSq(f0 - 1, nextR, promo);
      pushSq(f0 + 1, nextR, promo);
      if (r0 === startRank) {
        pushSq(f0, r0 + dir * 2);
      }
      break;
    }
    case 'n': {
      const jumps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
      jumps.forEach(([df, dr]) => pushSq(f0 + df, r0 + dr));
      break;
    }
    case 'b': {
      [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([df, dr]) => pushRay(df, dr));
      break;
    }
    case 'r': {
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([df, dr]) => pushRay(df, dr));
      break;
    }
    case 'q': {
      [[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([df, dr]) => pushRay(df, dr));
      break;
    }
    case 'k': {
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (df || dr) pushSq(f0 + df, r0 + dr);
        }
      }
      if (color === 'w' && fromSq === 'e1') {
        pushSq(6, 1);
        pushSq(2, 1);
      } else if (color === 'b' && fromSq === 'e8') {
        pushSq(6, 8);
        pushSq(2, 8);
      }
      break;
    }
  }

  return targets;
}

function syncPremoveVisualsInPlace(rerenderArrows = true) {
  const game = getCurrentGame();
  const hasQueue = premoveQueue.length > 0;
  const activeSquares = new Set();

  if (hasQueue) {
    for (let i = 0; i < premoveQueue.length; i++) {
      activeSquares.add(premoveQueue[i].from);
      activeSquares.add(premoveQueue[i].to);
    }
  }

  const projected = hasQueue ? getProjectedBoard(game) : null;

  squareElMap.forEach((sqEl, sqName) => {
    const isPre = activeSquares.has(sqName);
    sqEl.classList.toggle('premove-sq', isPre);

    // Show a subtle translucent ghost piece on empty projected landing squares for easy chaining
    let ghostKey = '';
    if (projected && !sqEl.dataset.piece && allowedColor) {
      const projPiece = projected.get(sqName);
      if (projPiece && projPiece.color === allowedColor) {
        ghostKey = projPiece.color + projPiece.type;
      }
    }

    if (sqEl.dataset.preGhost !== ghostKey) {
      const oldGhost = sqEl.querySelector('.premove-ghost');
      if (oldGhost) oldGhost.remove();
      if (ghostKey) {
        const wrap = document.createElement('div');
        wrap.className = 'premove-ghost';
        wrap.innerHTML = pieceSVG(ghostKey[0], ghostKey[1]);
        sqEl.appendChild(wrap);
      }
      sqEl.dataset.preGhost = ghostKey;
    } else if (ghostKey) {
      const existingGhost = sqEl.querySelector('.premove-ghost');
      if (existingGhost && existingGhost.style.opacity) {
        existingGhost.style.opacity = '';
      }
    }
  });

  syncTurnCursorsInPlace();
  if (rerenderArrows) {
    renderArrowLayer();
  }
}

function enqueuePremove(nextPremove) {
  if (!nextPremove || !nextPremove.from || !nextPremove.to) return;
  if (premoveQueue.length >= MAX_PREMOVE_QUEUE) return;
  premoveQueue.push({
    from: nextPremove.from,
    to: nextPremove.to,
    promotion: nextPremove.promotion || undefined
  });
  syncPremoveVisualsInPlace(true);
}

function shiftPremove() {
  if (!premoveQueue.length) return null;
  const next = premoveQueue.shift();
  syncPremoveVisualsInPlace(true);
  return next;
}

function clearPremove() {
  if (!premoveQueue.length) return;
  premoveQueue = [];
  syncPremoveVisualsInPlace(true);
}

// ---- GPU Piece Slide Animation ----

function getCastlingRookMove(move) {
  if (!move) return null;
  const isKingside =
    (move.flags && move.flags.includes('k')) ||
    (move.san && (move.san === 'O-O' || move.san === 'O-O+' || move.san === 'O-O#'));
  const isQueenside =
    (move.flags && move.flags.includes('q')) ||
    (move.san && (move.san === 'O-O-O' || move.san === 'O-O-O+' || move.san === 'O-O-O#'));
  if (!isKingside && !isQueenside) return null;
  const rank = move.color === 'w' ? '1' : '8';
  return isKingside
    ? { from: `h${rank}`, to: `f${rank}` }
    : { from: `a${rank}`, to: `d${rank}` };
}

function animateSquarePiece(fromSq, toSq) {
  if (!fromSq || !toSq || fromSq === toSq) return;
  const destSqEl = squareElMap.get(toSq);
  if (!destSqEl) return;
  const pieceEl = destSqEl.querySelector(':scope > .piece');
  if (!pieceEl || typeof pieceEl.animate !== 'function') return;

  const sqSize = boardEl.clientWidth / 8;
  if (!sqSize) return;

  const fromCol = flipped ? 7 - FILES.indexOf(fromSq[0]) : FILES.indexOf(fromSq[0]);
  const fromRow = flipped ? parseInt(fromSq[1], 10) - 1 : 8 - parseInt(fromSq[1], 10);
  const toCol = flipped ? 7 - FILES.indexOf(toSq[0]) : FILES.indexOf(toSq[0]);
  const toRow = flipped ? parseInt(toSq[1], 10) - 1 : 8 - parseInt(toSq[1], 10);

  const dx = (fromCol - toCol) * sqSize;
  const dy = (fromRow - toRow) * sqSize;
  if (!dx && !dy) return;

  destSqEl.style.zIndex = '12';
  const anim = pieceEl.animate(
    [
      { transform: `translate3d(${dx}px, ${dy}px, 0)` },
      { transform: 'translate3d(0, 0, 0)' }
    ],
    { duration: 155, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
  );

  const cleanup = () => {
    if (destSqEl.style.zIndex === '12') destSqEl.style.zIndex = '';
  };
  anim.onfinish = cleanup;
  anim.oncancel = cleanup;
}

function animateMoveSlide(move, reverse = false) {
  if (!move) return;
  if (reverse) {
    animateSquarePiece(move.to, move.from);
    const rook = getCastlingRookMove(move);
    if (rook) animateSquarePiece(rook.to, rook.from);
  } else {
    animateSquarePiece(move.from, move.to);
    const rook = getCastlingRookMove(move);
    if (rook) animateSquarePiece(rook.from, rook.to);
  }
}

// ---- Right-Click User Drawings (Arrows & Square Highlights) ----

function getDrawPalette(e) {
  if (e.shiftKey) return USER_DRAW_COLORS.red;
  if (e.altKey) return USER_DRAW_COLORS.green;
  if (e.ctrlKey || e.metaKey) return USER_DRAW_COLORS.blue;
  return USER_DRAW_COLORS.default;
}

function syncUserHighlightsInPlace() {
  squareElMap.forEach((sqEl, sqName) => {
    const color = userHighlights.get(sqName) || '';
    if (sqEl.dataset.userHl === color) return;
    sqEl.dataset.userHl = color;

    let hlEl = sqEl.querySelector('.user-highlight');
    if (!color) {
      if (hlEl) hlEl.remove();
    } else {
      if (!hlEl) {
        hlEl = document.createElement('div');
        hlEl.className = 'user-highlight';
        sqEl.appendChild(hlEl);
      }
      hlEl.style.background = color;
    }
  });
}

function clearUserDrawings(rerender = true) {
  const hadAny = userArrows.length > 0 || userHighlights.size > 0 || Boolean(previewUserArrow);
  userArrows = [];
  previewUserArrow = null;
  userHighlights.clear();
  if (hadAny && rerender) {
    syncUserHighlightsInPlace();
    renderArrowLayer();
  }
}

function toggleUserHighlight(sq, hlColor) {
  if (userHighlights.get(sq) === hlColor) {
    userHighlights.delete(sq);
  } else {
    userHighlights.set(sq, hlColor);
  }
  syncUserHighlightsInPlace();
}

function toggleUserArrow(from, to, arrowColor) {
  const idx = userArrows.findIndex((a) => a.from === from && a.to === to);
  if (idx >= 0) {
    if (userArrows[idx].color === arrowColor) {
      userArrows.splice(idx, 1);
    } else {
      userArrows[idx].color = arrowColor;
    }
  } else {
    userArrows.push({ from, to, color: arrowColor, opacity: 0.86, isUser: true });
  }
  renderArrowLayer();
}

// ---- Square Indicators & Grid Rendering ----

function syncSquareIndicator(sqEl, mode) {
  if (sqEl.dataset.ind === mode) return;
  const oldInd = sqEl.querySelector('.legal-dot, .legal-ring');
  if (oldInd) oldInd.remove();
  sqEl.dataset.ind = mode;
  if (mode === 'dot' || mode === 'ring') {
    const ind = document.createElement('div');
    ind.className = mode === 'ring' ? 'legal-ring' : 'legal-dot';
    sqEl.appendChild(ind);
  }
}

function updateSelectionHighlights() {
  const targetSet = new Set(legalTargets.map((m) => m.to));
  squareElMap.forEach((sqEl, sqName) => {
    sqEl.classList.toggle('selected', sqName === selectedSquare);
    if (targetSet.has(sqName)) {
      syncSquareIndicator(sqEl, sqEl.dataset.piece ? 'ring' : 'dot');
    } else {
      syncSquareIndicator(sqEl, '');
    }
  });
}

function syncTurnCursorsInPlace() {
  const game = getCurrentGame();
  const board = game.board();
  const turn = game.turn();
  const canDragTurn = interactive && (!allowedColor || allowedColor === turn);
  const canDragPre = isPremovePhase(game);
  const projected = canDragPre ? getProjectedBoard(game) : null;

  squareElMap.forEach((sqEl, sqName) => {
    const origCol = FILES.indexOf(sqName[0]);
    const origRow = 8 - parseInt(sqName[1], 10);
    const piece = board[origRow][origCol];
    const projPiece = projected ? projected.get(sqName) : null;

    const draggable = Boolean(
      (canDragTurn && piece && piece.color === turn) ||
      (canDragPre && projPiece && projPiece.color === allowedColor)
    );
    sqEl.classList.toggle('has-turn-piece', draggable);
  });
}

function ensureBoardGrid() {
  if (builtFlipped === flipped && squareElMap.size === 64) return;

  const ranksOrder = flipped ? [...RANKS].reverse() : RANKS;
  const filesOrder = flipped ? [...FILES].reverse() : FILES;
  const frag = document.createDocumentFragment();
  squareElMap.clear();

  ranksOrder.forEach((rank, rIdx) => {
    filesOrder.forEach((file, fIdx) => {
      const sqName = `${file}${rank}`;
      const origRow = 8 - parseInt(rank, 10);
      const origCol = FILES.indexOf(file);
      const isLight = (origRow + origCol) % 2 === 0;

      const sqEl = document.createElement('div');
      sqEl.className = `square ${isLight ? 'light' : 'dark'}`;
      sqEl.dataset.square = sqName;
      sqEl.dataset.piece = '';
      sqEl.dataset.ind = '';
      sqEl.dataset.userHl = '';
      sqEl.dataset.preGhost = '';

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

      squareElMap.set(sqName, sqEl);
      frag.appendChild(sqEl);
    });
  });

  boardEl.innerHTML = '';
  boardEl.appendChild(frag);
  builtFlipped = flipped;
}

function renderBoard() {
  ensureBoardGrid();

  const game = getCurrentGame();
  const board = game.board();
  const lastMove = currentPly > 0 ? moveHistory[currentPly - 1] : null;
  const inCheck = game.inCheck ? game.inCheck() : game.isCheck();
  const turn = game.turn();
  const targetSet = legalTargets.length ? new Set(legalTargets.map((m) => m.to)) : null;

  squareElMap.forEach((sqEl, sqName) => {
    const origCol = FILES.indexOf(sqName[0]);
    const origRow = 8 - parseInt(sqName[1], 10);
    const piece = board[origRow][origCol];
    const pieceKey = piece ? piece.color + piece.type : '';

    sqEl.classList.toggle('last-move', Boolean(lastMove && (lastMove.from === sqName || lastMove.to === sqName)));
    sqEl.classList.toggle('selected', selectedSquare === sqName);
    sqEl.classList.toggle('hint-square', hintSquare === sqName);
    sqEl.classList.toggle('in-check', Boolean(inCheck && piece && piece.type === 'k' && piece.color === turn));

    if (sqEl.dataset.piece !== pieceKey) {
      const existingPiece = sqEl.querySelector(':scope > .piece');
      if (existingPiece) existingPiece.remove();
      if (piece) {
        sqEl.insertAdjacentHTML('beforeend', pieceSVG(piece.color, piece.type));
      }
      sqEl.dataset.piece = pieceKey;
    } else if (piece) {
      const existingPiece = sqEl.querySelector(':scope > .piece');
      if (existingPiece && existingPiece.style.opacity) {
        existingPiece.style.opacity = '';
      }
    }

    if (targetSet && targetSet.has(sqName)) {
      syncSquareIndicator(sqEl, piece ? 'ring' : 'dot');
    } else {
      syncSquareIndicator(sqEl, '');
    }
  });

  syncPremoveVisualsInPlace(false);
  syncUserHighlightsInPlace();
  renderMoveList();
  updateStatusAndFen(game);
  renderArrowLayer();
}

boardEl.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

// Unified Smooth GPU-Accelerated Pointer Drag + Click-to-Move + Multi-Premove + Right-Click Drawing
boardEl.addEventListener('pointerdown', (e) => {
  if (!promoModalEl.classList.contains('hidden')) return;

  const boardRect = boardEl.getBoundingClientRect();
  const sqName = squareFromPoint(e.clientX, e.clientY, boardRect);
  if (!sqName) return;

  // Right-click: cancel queued premove chain OR draw user arrows/highlights
  if (e.button === 2) {
    e.preventDefault();
    if (premoveQueue.length > 0) {
      clearPremove();
      clearSelection();
      updateSelectionHighlights();
      return;
    }
    rightDragState = {
      fromSq: sqName,
      hoverSq: sqName,
      boardRect,
      palette: getDrawPalette(e)
    };
    previewUserArrow = null;
    return;
  }

  if (e.pointerType === 'mouse' && e.button !== 0) return;

  clearUserDrawings(true);

  const game = getCurrentGame();

  // --- Multi-Premove input path (chains on top of projected virtual board) ---
  if (isPremovePhase(game)) {
    e.preventDefault();

    if (selectedSquare && legalTargets.some((m) => m.to === sqName)) {
      const match = legalTargets.find((m) => m.to === sqName);
      enqueuePremove({ from: selectedSquare, to: sqName, promotion: match ? match.promotion : undefined });
      clearSelection();
      updateSelectionHighlights();
      playNavSound('move');
      return;
    }

    const projected = getProjectedBoard(game);
    const piece = projected.get(sqName);
    if (piece && piece.color === allowedColor) {
      const wasAlreadySelected = selectedSquare === sqName;
      selectedSquare = sqName;
      legalTargets = getPremoveTargets(projected, sqName, allowedColor);
      updateSelectionHighlights();

      const sqEl = squareElMap.get(sqName);
      const sqSize = boardRect.width / 8;
      const ghostChild = sqEl ? sqEl.querySelector('.premove-ghost') : null;
      const realChild = sqEl ? sqEl.querySelector(':scope > .piece') : null;
      const sourcePieceEl = ghostChild || (sqEl && sqEl.dataset.piece === piece.color + piece.type ? realChild : null);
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
        hoveredEl: null,
        isPremoveDrag: true
      };
    } else {
      // Clicking an empty/non-own square clears the premove queue
      clearPremove();
      clearSelection();
      updateSelectionHighlights();
    }
    return;
  }

  // --- Locked board (e.g. peeking during a live bot match) -> auto-snap back ---
  if (!interactive) {
    if (typeof lockedBoardClickHook === 'function') {
      e.preventDefault();
      lockedBoardClickHook();
    }
    return;
  }

  // --- Normal interactive move path ---
  e.preventDefault();
  if (allowedColor && game.turn() !== allowedColor) return;

  if (selectedSquare && legalTargets.some((m) => m.to === sqName)) {
    attemptMove(selectedSquare, sqName, legalTargets, { skipAnim: false });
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
    const sourcePieceEl = sqEl ? sqEl.querySelector(':scope > .piece') : null;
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
      hoveredEl: null,
      isPremoveDrag: false
    };
  } else {
    clearSelection();
    updateSelectionHighlights();
  }
});

window.addEventListener('pointermove', (e) => {
  if (rightDragState) {
    const hoverSq = squareFromPoint(e.clientX, e.clientY, rightDragState.boardRect);
    if (hoverSq !== rightDragState.hoverSq) {
      rightDragState.hoverSq = hoverSq;
      if (hoverSq && hoverSq !== rightDragState.fromSq) {
        previewUserArrow = {
          from: rightDragState.fromSq,
          to: hoverSq,
          color: rightDragState.palette.arrow,
          opacity: 0.52,
          isUser: true
        };
      } else {
        previewUserArrow = null;
      }
      renderArrowLayer();
    }
    return;
  }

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

function finishRightDrag(e) {
  if (!rightDragState) return;
  const { fromSq, boardRect, palette } = rightDragState;
  rightDragState = null;
  previewUserArrow = null;

  const targetSq = e ? squareFromPoint(e.clientX, e.clientY, boardRect) : null;
  if (!targetSq) {
    renderArrowLayer();
    return;
  }

  if (targetSq === fromSq) {
    toggleUserHighlight(fromSq, palette.hl);
    renderArrowLayer();
  } else {
    toggleUserArrow(fromSq, targetSq, palette.arrow);
  }
}

function finishDrag(e) {
  if (rightDragState && (!e || e.button === 2)) {
    finishRightDrag(e);
    return;
  }

  if (!dragState) return;
  const { fromSq, boardRect, moved, ghostEl, sourcePieceEl, wasAlreadySelected, hoveredEl, isPremoveDrag } = dragState;
  dragState = null;

  ghostEl.remove();
  if (sourcePieceEl) sourcePieceEl.style.opacity = '';
  if (hoveredEl) hoveredEl.classList.remove('drag-over');

  const targetSq = e ? squareFromPoint(e.clientX, e.clientY, boardRect) : null;

  if (isPremoveDrag) {
    if (targetSq && targetSq !== fromSq) {
      const match = legalTargets.find((m) => m.to === targetSq);
      if (match) {
        enqueuePremove({ from: fromSq, to: targetSq, promotion: match.promotion });
        playNavSound('move');
      }
      clearSelection();
      updateSelectionHighlights();
    } else if (!moved && wasAlreadySelected) {
      clearSelection();
      updateSelectionHighlights();
    } else if (!targetSq) {
      clearSelection();
      updateSelectionHighlights();
    }
    return;
  }

  if (targetSq && targetSq !== fromSq) {
    if (legalTargets.some((m) => m.to === targetSq)) {
      attemptMove(fromSq, targetSq, legalTargets, { skipAnim: true });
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
window.addEventListener('pointercancel', () => {
  finishRightDrag(null);
  finishDrag(null);
});

function attemptMove(from, to, precomputedMoves, moveOpts = {}) {
  const game = getCurrentGame();
  const candidates = precomputedMoves || game.moves({ square: from, verbose: true });
  const matching = candidates.filter((m) => m.from === from && m.to === to);
  if (matching.length === 0) {
    clearSelection();
    updateSelectionHighlights();
    return;
  }

  if (matching.some((m) => m.promotion)) {
    pendingPromotion = { from, to, color: game.turn(), skipAnim: Boolean(moveOpts.skipAnim) };
    openPromotionModal(game.turn());
    return;
  }

  executeMove(from, to, undefined, moveOpts);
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
        const { from, to, skipAnim } = pendingPromotion;
        pendingPromotion = null;
        executeMove(from, to, type, { skipAnim });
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
  if (!opts.keepPremoves) {
    premoveQueue = [];
  }
  clearUserDrawings(false);
  currentArrows = [];

  if (!opts.silentSound) {
    playSound(getMoveSoundKind(move, game));
  }

  renderBoard();
  if (!opts.skipAnim) {
    animateMoveSlide(move, false);
  }
  notifyPositionChange('move');
  return move;
}

function playUciSequence(uciList, expectedFenCore) {
  if (!interactive || !Array.isArray(uciList) || !uciList.length) return false;
  if (expectedFenCore && fenCoreKey(getCurrentFen()) !== expectedFenCore) return false;

  const game = getCurrentGame();
  if (allowedColor && game.turn() !== allowedColor) return false;

  if (uciList.length === 1) {
    const u = uciList[0];
    if (!u || u.length < 4) return false;
    return Boolean(executeMove(u.slice(0, 2), u.slice(2, 4), u[4], { skipAnim: false }));
  }

  if (currentPly < moveHistory.length) {
    moveHistory = moveHistory.slice(0, currentPly);
  }

  for (let i = 0; i < uciList.length - 1; i++) {
    const u = uciList[i];
    if (!u || u.length < 4) break;
    let m = null;
    try {
      m = game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    } catch (_) {
      m = null;
    }
    if (!m) break;
    moveHistory.push(m);
    currentPly = moveHistory.length;
    cachedFen = game.fen();
  }

  const lastUci = uciList[uciList.length - 1];
  if (lastUci && lastUci.length >= 4) {
    return Boolean(executeMove(lastUci.slice(0, 2), lastUci.slice(2, 4), lastUci[4], { skipAnim: false }));
  }

  renderBoard();
  notifyPositionChange('move');
  return true;
}

function scheduleMoveListScroll(activeChip) {
  if (!activeChip) return;
  if (scrollRaf) cancelAnimationFrame(scrollRaf);
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    const listRect = moveListEl.getBoundingClientRect();
    const chipRect = activeChip.getBoundingClientRect();
    if (chipRect.top < listRect.top) {
      moveListEl.scrollTop -= (listRect.top - chipRect.top) + 6;
    } else if (chipRect.bottom > listRect.bottom) {
      moveListEl.scrollTop += (chipRect.bottom - listRect.bottom) + 6;
    }
  });
}

function createMoveChip(plyIndex, san) {
  const btn = document.createElement('button');
  btn.className = 'move-chip';
  btn.textContent = san;
  btn.addEventListener('click', () => goToPly(plyIndex));
  return btn;
}

function syncActiveMoveChip() {
  const nextIdx = currentPly - 1;
  if (activeChipIndex >= 0 && renderedChips[activeChipIndex]) {
    renderedChips[activeChipIndex].classList.remove('active');
  }
  activeChipIndex = nextIdx;
  if (nextIdx >= 0 && renderedChips[nextIdx]) {
    const chip = renderedChips[nextIdx];
    chip.classList.add('active');
    scheduleMoveListScroll(chip);
  }
}

function sameSanPrefix(count) {
  for (let i = 0; i < count; i++) {
    if (renderedSans[i] !== moveHistory[i].san) return false;
  }
  return true;
}

function renderMoveList() {
  if (moveHistory.length === 0) {
    if (renderedSans.length > 0 || !moveListEl.querySelector('.empty-hint')) {
      moveListEl.innerHTML = '<p class="empty-hint">Play a move on the board to begin.</p>';
    }
    renderedSans = [];
    renderedChips = [];
    activeChipIndex = -1;
    return;
  }

  if (moveHistory.length === renderedSans.length && sameSanPrefix(renderedSans.length)) {
    syncActiveMoveChip();
    return;
  }

  if (moveHistory.length === renderedSans.length + 1 && sameSanPrefix(renderedSans.length)) {
    const idx = renderedSans.length;
    const san = moveHistory[idx].san;
    const chip = createMoveChip(idx + 1, san);

    if (idx === 0) {
      moveListEl.innerHTML = '';
    }

    if (idx % 2 === 0) {
      const row = document.createElement('div');
      row.className = 'move-row';
      const num = document.createElement('span');
      num.className = 'move-num';
      num.textContent = `${idx / 2 + 1}.`;
      row.appendChild(num);
      row.appendChild(chip);
      moveListEl.appendChild(row);
    } else {
      const lastRow = moveListEl.lastElementChild;
      if (lastRow && lastRow.classList.contains('move-row')) {
        lastRow.appendChild(chip);
      }
    }

    renderedSans.push(san);
    renderedChips.push(chip);
    syncActiveMoveChip();
    return;
  }

  const frag = document.createDocumentFragment();
  const nextSans = [];
  const nextChips = [];

  for (let i = 0; i < moveHistory.length; i += 2) {
    const row = document.createElement('div');
    row.className = 'move-row';

    const num = document.createElement('span');
    num.className = 'move-num';
    num.textContent = `${i / 2 + 1}.`;
    row.appendChild(num);

    const wSan = moveHistory[i].san;
    const wBtn = createMoveChip(i + 1, wSan);
    row.appendChild(wBtn);
    nextSans.push(wSan);
    nextChips.push(wBtn);

    if (moveHistory[i + 1]) {
      const bSan = moveHistory[i + 1].san;
      const bBtn = createMoveChip(i + 2, bSan);
      row.appendChild(bBtn);
      nextSans.push(bSan);
      nextChips.push(bBtn);
    }

    frag.appendChild(row);
  }

  moveListEl.innerHTML = '';
  moveListEl.appendChild(frag);
  renderedSans = nextSans;
  renderedChips = nextChips;
  activeChipIndex = -1;
  syncActiveMoveChip();
}

function updateStatusAndFen(game) {
  fenInputEl.value = getCurrentFen();

  if (statusOverrideText) {
    statusPillEl.textContent = statusOverrideText;
    statusPillEl.classList.add('is-peek-pill');
    return;
  }

  statusPillEl.classList.remove('is-peek-pill');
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
  const stepDelta = clamped - prevPly;

  if (cachedGame && stepDelta === 1) {
    try {
      const m = moveHistory[currentPly];
      const res = cachedGame.move({ from: m.from, to: m.to, promotion: m.promotion });
      if (res) cachedFen = cachedGame.fen();
      else invalidateGameCache();
    } catch (_) {
      invalidateGameCache();
    }
  } else if (cachedGame && stepDelta === -1) {
    try {
      const undone = cachedGame.undo();
      if (undone) cachedFen = cachedGame.fen();
      else invalidateGameCache();
    } catch (_) {
      invalidateGameCache();
    }
  } else {
    invalidateGameCache();
  }

  currentPly = clamped;
  clearSelection();
  premoveQueue = [];
  clearUserDrawings(false);
  currentArrows = [];

  if (!opts.silent) {
    if (clamped > prevPly) {
      const m = moveHistory[clamped - 1];
      playNavSound(getMoveSoundKind(m, getCurrentGame()));
    } else {
      playNavSound('move');
    }
  }

  renderBoard();

  if (!opts.skipAnim) {
    if (stepDelta === 1) {
      animateMoveSlide(moveHistory[clamped - 1], false);
    } else if (stepDelta === -1) {
      animateMoveSlide(moveHistory[clamped], true);
    }
  }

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
  statusOverrideText = null;
  statusOverrideClick = null;
  invalidateGameCache();
  clearSelection();
  premoveQueue = [];
  clearUserDrawings(false);
  currentArrows = [];
  renderBoard();
  notifyPositionChange('reset', true);
}

function undoMove() {
  if (currentPly === 0) return false;
  const undone = moveHistory[currentPly - 1];
  moveHistory = moveHistory.slice(0, currentPly - 1);
  currentPly = moveHistory.length;
  invalidateGameCache();
  clearSelection();
  premoveQueue = [];
  clearUserDrawings(false);
  currentArrows = [];
  playNavSound('move');
  renderBoard();
  if (undone) animateMoveSlide(undone, true);
  notifyPositionChange('undo');
  return true;
}

function exportPgn() {
  const full = buildChessAt(moveHistory.length);
  return full.pgn();
}

// SVG Arrow Renderer (Engine + Threat + Multi-Premove Chain + User Right-Click Arrows)
function squareCenter(sq) {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = 8 - parseInt(sq[1], 10);
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? 7 - rankIdx : rankIdx;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

function renderArrowLayer() {
  const premoveArrows = premoveQueue.map((pm, idx) => ({
    from: pm.from,
    to: pm.to,
    color: '#c94c8a',
    opacity: 0.78,
    isPremove: true,
    label: String(idx + 1)
  }));

  const allArrows = [
    ...currentArrows,
    ...premoveArrows,
    ...userArrows,
    ...(previewUserArrow ? [previewUserArrow] : [])
  ];

  if (!allArrows.length) {
    if (arrowLayerEl.innerHTML !== '') arrowLayerEl.innerHTML = '';
    return;
  }

  const defs = `<defs>${allArrows
    .map(
      (a, idx) =>
        `<marker id="ah-${idx}" markerWidth="4.2" markerHeight="4.2" refX="2.3" refY="2.1" orient="auto">
          <path d="M0,0.4 L3.4,2.1 L0,3.8 z" fill="${a.color || '#4fa63a'}" />
        </marker>`
    )
    .join('')}</defs>`;

  const shapes = allArrows
    .map((a, idx) => {
      const p1 = squareCenter(a.from);
      const p2 = squareCenter(a.to);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (!len) return '';

      const color = a.color || '#4fa63a';
      const opacity = a.opacity != null ? a.opacity : 0.88;
      const strokeW = a.isPremove ? 9.5 : a.isUser ? 14 : 13;
      const dashAttr = a.dashed ? ' stroke-dasharray="19 13"' : '';

      const df = Math.abs(FILES.indexOf(a.to[0]) - FILES.indexOf(a.from[0]));
      const dr = Math.abs(parseInt(a.to[1], 10) - parseInt(a.from[1], 10));
      const isKnight = (df === 1 && dr === 2) || (df === 2 && dr === 1);

      let pathEl = '';
      // Offset premove badges slightly toward destination so back-and-forth premoves never overlap
      const badgeT = a.isPremove ? 0.62 : 0.5;
      let bx = p1.x + dx * badgeT;
      let by = p1.y + dy * badgeT;

      if (isKnight) {
        const horizontalFirst = Math.abs(dx) > Math.abs(dy);
        const cx = horizontalFirst ? p2.x : p1.x;
        const cy = horizontalFirst ? p1.y : p2.y;
        const u1x = Math.sign(cx - p1.x);
        const u1y = Math.sign(cy - p1.y);
        const u2x = Math.sign(p2.x - cx);
        const u2y = Math.sign(p2.y - cy);
        const r = 18;

        const sx = p1.x + u1x * 16;
        const sy = p1.y + u1y * 16;
        const c1x = cx - u1x * r;
        const c1y = cy - u1y * r;
        const c2x = cx + u2x * r;
        const c2y = cy + u2y * r;
        const ex = p2.x - u2x * (a.isPremove ? 20 : 24);
        const ey = p2.y - u2y * (a.isPremove ? 20 : 24);

        bx = cx;
        by = cy;
        pathEl = `<path d="M ${sx} ${sy} L ${c1x} ${c1y} Q ${cx} ${cy} ${c2x} ${c2y} L ${ex} ${ey}"
          fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}
          marker-end="url(#ah-${idx})" />`;
      } else {
        const ux = dx / len;
        const uy = dy / len;
        const x1 = p1.x + ux * 16;
        const y1 = p1.y + uy * 16;
        const x2 = p2.x - ux * (a.isPremove ? 20 : 24);
        const y2 = p2.y - uy * (a.isPremove ? 20 : 24);

        pathEl = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
          stroke="${color}" stroke-width="${strokeW}" stroke-linecap="round"${dashAttr}
          marker-end="url(#ah-${idx})" />`;
      }

      let badge = '';
      if (a.label) {
        const radius = a.isPremove ? 12.5 : 15;
        const fontSize = a.isPremove ? 12 : 14;
        const textDy = a.isPremove ? 4.2 : 5;
        badge = `
          <g opacity="${Math.min(1, opacity + 0.16)}">
            <circle cx="${bx}" cy="${by}" r="${radius}" fill="${color}" stroke="#fffaf3" stroke-width="2.2" />
            <text x="${bx}" y="${by + textDy}" text-anchor="middle" fill="#fffaf3" font-size="${fontSize}" font-weight="800" font-family="Plus Jakarta Sans, system-ui, sans-serif">${a.label}</text>
          </g>`;
      }

      return `
        <g>
          <g opacity="${opacity}">
            ${pathEl}
          </g>
          ${badge}
        </g>`;
    })
    .join('');

  arrowLayerEl.innerHTML = defs + shapes;
}

function setArrows(arrows = []) {
  currentArrows = arrows;
  renderArrowLayer();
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
  getLiveFen,
  getStartFen: () => startFen,
  getHistory: () => [...moveHistory],
  getPly: () => currentPly,
  isFlipped: () => flipped,
  getPieceSvg: pieceSVG,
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
  playUciSequence,
  undo: undoMove,
  exportPgn,
  setArrows,
  clearUserDrawings: () => clearUserDrawings(true),
  setPremoveEnabled: (enabled) => {
    premoveEnabled = Boolean(enabled);
    if (!premoveEnabled) clearPremove();
    syncTurnCursorsInPlace();
  },
  getPremove: () => (premoveQueue.length ? { ...premoveQueue[0] } : null),
  getPremoves: () => premoveQueue.map((pm) => ({ ...pm })),
  shiftPremove,
  clearPremove,
  clearPremoves: clearPremove,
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
  setLockedBoardClickHook: (fn) => {
    lockedBoardClickHook = typeof fn === 'function' ? fn : null;
  },
  setStatusOverride: (text, onClick) => {
    statusOverrideText = text || null;
    statusOverrideClick = typeof onClick === 'function' ? onClick : null;
    updateStatusAndFen(getCurrentGame());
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
    statusOverrideText = null;
    statusOverrideClick = null;
    invalidateGameCache();
    clearSelection();
    premoveQueue = [];
    clearUserDrawings(false);
    currentArrows = [];
    renderBoard();
    notifyPositionChange('load', true);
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
    statusOverrideText = null;
    statusOverrideClick = null;
    invalidateGameCache();
    clearSelection();
    premoveQueue = [];
    clearUserDrawings(false);
    currentArrows = [];
    renderBoard();
    notifyPositionChange('load', true);
    return true;
  }
};

// Initial Render
renderBoard();
