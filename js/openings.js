/* ============================================================================
   Kiyo's Chess World — js/openings.js
   Local Lichess ECO Opening Book (data/a.tsv - e.tsv) + Book Move Tagger
   Exposes: window.KiyoOpenings
   ============================================================================ */

(function () {
  'use strict';

  const TSV_FILES = [
    'data/a.tsv',
    'data/b.tsv',
    'data/c.tsv',
    'data/d.tsv',
    'data/e.tsv'
  ];

  const STANDARD_START_KEY = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

  // Exact normalized SAN string -> { eco, name, pgn, moves, plyCount }
  const sanMap = new Map();
  // Every prefix of every book opening -> true (for accurate Book move tagging)
  const prefixSet = new Set();
  // Normalized 4-field FEN -> { eco, name, pgn, moves, plyCount } (built lazily)
  const fenMap = new Map();
  // All parsed entries for background FEN indexing
  const allEntries = [];

  let isLoaded = false;
  let fenIndexed = false;
  let currentOpening = null;
  const listeners = new Set();

  // ---- Helpers ----

  function normalizeSan(san) {
    if (!san || typeof san !== 'string') return '';
    return san.trim().replace(/[+#!?]+$/g, '');
  }

  function extractSanArray(history) {
    if (!Array.isArray(history)) return [];
    return history
      .map((item) => (typeof item === 'string' ? item : item && item.san ? item.san : ''))
      .map(normalizeSan)
      .filter(Boolean);
  }

  function parseTsvPgnToSans(pgnText) {
    if (!pgnText) return [];
    return pgnText
      .replace(/\d+\.{1,3}\s*/g, '')
      .trim()
      .split(/\s+/)
      .map(normalizeSan)
      .filter(Boolean);
  }

  function fenPositionKey(fen) {
    if (!fen || typeof fen !== 'string') return '';
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) return fen.trim();
    return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]}`;
  }

  function isStandardStartFen(fen) {
    return fenPositionKey(fen) === STANDARD_START_KEY;
  }

  function emitChange(info) {
    currentOpening = info;
    listeners.forEach((cb) => {
      try {
        cb(info);
      } catch (err) {
        console.error('[KiyoOpenings] Listener error:', err);
      }
    });
  }

  // ---- TSV Loading & Indexing ----

  async function loadAllTsvFiles() {
    try {
      const responses = await Promise.all(
        TSV_FILES.map((url) =>
          fetch(url).then((res) => {
            if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
            return res.text();
          })
        )
      );

      for (const text of responses) {
        const lines = text.replace(/\r/g, '').split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          const cols = line.split('\t');
          if (cols.length < 3) continue;

          const eco = cols[0].trim();
          const name = cols[1].trim();
          const pgn = cols[2].trim();

          // Skip TSV header row
          if (eco.toLowerCase() === 'eco' && name.toLowerCase() === 'name') continue;

          const moves = parseTsvPgnToSans(pgn);
          if (!moves.length) continue;

          const entry = { eco, name, pgn, moves, plyCount: moves.length };
          const fullKey = moves.join(' ');

          // Prefer first/canonical entry if duplicate move order exists
          if (!sanMap.has(fullKey)) {
            sanMap.set(fullKey, entry);
          }

          // Register every prefix so intermediate book plies stay tagged as Book
          let prefix = '';
          for (let p = 0; p < moves.length; p++) {
            prefix = p === 0 ? moves[0] : `${prefix} ${moves[p]}`;
            prefixSet.add(prefix);
          }

          allEntries.push(entry);
        }
      }

      isLoaded = true;
      updateFromBoard();
      scheduleBackgroundFenIndex();
      return true;
    } catch (err) {
      console.error('[KiyoOpenings] Could not load ECO TSV files:', err);
      updateBadgeUI({
        eco: '',
        name: 'Opening book unavailable',
        inBook: false,
        status: 'error'
      });
      return false;
    }
  }

  // Builds FEN transposition table in small non-blocking chunks
  function scheduleBackgroundFenIndex() {
    if (fenIndexed || !allEntries.length) return;

    const startWhenChessReady = (attempts = 0) => {
      if (typeof window.Chess !== 'function') {
        if (attempts < 40) {
          setTimeout(() => startWhenChessReady(attempts + 1), 150);
        }
        return;
      }

      let idx = 0;
      const CHUNK_SIZE = 45;

      function processChunk() {
        const end = Math.min(idx + CHUNK_SIZE, allEntries.length);
        for (; idx < end; idx++) {
          const entry = allEntries[idx];
          try {
            const chess = new window.Chess();
            let ok = true;
            for (let m = 0; m < entry.moves.length; m++) {
              const res = chess.move(entry.moves[m]);
              if (!res) {
                ok = false;
                break;
              }
            }
            if (ok) {
              const key = fenPositionKey(chess.fen());
              if (!fenMap.has(key)) {
                fenMap.set(key, entry);
              }
            }
          } catch (_) {
            // Skip malformed line if any
          }
        }

        if (idx < allEntries.length) {
          if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(processChunk, { timeout: 250 });
          } else {
            setTimeout(processChunk, 16);
          }
        } else {
          fenIndexed = true;
          updateFromBoard();
        }
      }

      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(processChunk, { timeout: 400 });
      } else {
        setTimeout(processChunk, 50);
      }
    };

    startWhenChessReady();
  }

  // ---- Detection & Game Review Helpers ----

  function lookupFen(fen) {
    if (!fen) return null;
    const match = fenMap.get(fenPositionKey(fen));
    return match ? { eco: match.eco, name: match.name, pgn: match.pgn, plyCount: match.plyCount } : null;
  }

  /**
   * Detects the opening for a given history array at a specific ply (defaults to end of history).
   * Optionally accepts currentFen for transposition & custom-FEN awareness.
   */
  function detect(historyOrSans, ply, currentFen) {
    const sans = extractSanArray(historyOrSans);
    const targetPly =
      typeof ply === 'number' ? Math.max(0, Math.min(ply, sans.length)) : sans.length;

    if (targetPly === 0) {
      if (currentFen && !isStandardStartFen(currentFen)) {
        const fenHit = lookupFen(currentFen);
        if (fenHit) {
          return {
            eco: fenHit.eco,
            name: fenHit.name,
            pgn: fenHit.pgn,
            plyMatched: fenHit.plyCount,
            inBook: true,
            isExactMatch: true,
            transposed: true,
            status: 'opening'
          };
        }
        return {
          eco: '',
          name: 'Custom Position',
          pgn: '',
          plyMatched: 0,
          inBook: false,
          isExactMatch: false,
          transposed: false,
          status: 'custom'
        };
      }
      return {
        eco: '',
        name: 'Starting Position',
        pgn: '',
        plyMatched: 0,
        inBook: false,
        isExactMatch: false,
        transposed: false,
        status: 'start'
      };
    }

    if (!isLoaded) {
      return {
        eco: '',
        name: 'Loading opening book…',
        pgn: '',
        plyMatched: 0,
        inBook: false,
        isExactMatch: false,
        transposed: false,
        status: 'loading'
      };
    }

    const slice = sans.slice(0, targetPly);
    const currentKey = slice.join(' ');
    const exactEntry = sanMap.get(currentKey) || null;
    const inPrefixTree = prefixSet.has(currentKey);

    // Find deepest matching opening up to targetPly
    let bestMatch = exactEntry;
    let plyMatched = exactEntry ? targetPly : 0;

    if (!bestMatch) {
      for (let len = targetPly - 1; len >= 1; len--) {
        const subKey = slice.slice(0, len).join(' ');
        const hit = sanMap.get(subKey);
        if (hit) {
          bestMatch = hit;
          plyMatched = len;
          break;
        }
      }
    }

    // Check transposition via FEN if we didn't get an exact SAN hit
    let transposed = false;
    let fenHit = null;
    if (!exactEntry && currentFen) {
      fenHit = lookupFen(currentFen);
      if (fenHit && (!bestMatch || fenHit.plyCount >= plyMatched)) {
        bestMatch = fenHit;
        plyMatched = targetPly;
        transposed = true;
      }
    }

    const inBook = Boolean(exactEntry || inPrefixTree || (fenHit && targetPly <= 24));

    if (!bestMatch) {
      return {
        eco: '',
        name: inBook ? 'Book Opening' : 'Unclassified Opening',
        pgn: '',
        plyMatched: 0,
        inBook,
        isExactMatch: false,
        transposed: false,
        status: inBook ? 'book' : 'unknown'
      };
    }

    return {
      eco: bestMatch.eco,
      name: bestMatch.name,
      pgn: bestMatch.pgn,
      plyMatched,
      inBook,
      isExactMatch: Boolean(exactEntry || fenHit),
      transposed,
      status: 'opening'
    };
  }

  /**
   * For Chat 4 Game Review:
   * Walks from ply 1 forward and returns all contiguous book plies (1-indexed),
   * the lastBookPly number, and the deepest detected opening in the game.
   */
  function getBookPlies(historyOrSans) {
    const sans = extractSanArray(historyOrSans);
    const bookPlies = new Set();
    let lastBookPly = 0;
    let bestOpening = null;

    if (!isLoaded || !sans.length) {
      return { lastBookPly: 0, bookPlies, opening: null };
    }

    let chess = null;
    if (fenIndexed && typeof window.Chess === 'function') {
      try {
        chess = new window.Chess();
      } catch (_) {
        chess = null;
      }
    }

    let stillInBook = true;
    let prefix = '';

    for (let i = 0; i < sans.length; i++) {
      const ply = i + 1;
      prefix = i === 0 ? sans[0] : `${prefix} ${sans[i]}`;

      let fenHit = null;
      if (chess) {
        try {
          const moved = chess.move(sans[i]);
          if (moved && ply <= 24) {
            fenHit = fenMap.get(fenPositionKey(chess.fen())) || null;
          } else if (!moved) {
            chess = null;
          }
        } catch (_) {
          chess = null;
        }
      }

      const sanHit = sanMap.get(prefix) || null;
      const inTree = prefixSet.has(prefix);

      if (sanHit) {
        bestOpening = { eco: sanHit.eco, name: sanHit.name, pgn: sanHit.pgn, plyMatched: ply };
      } else if (fenHit && (!bestOpening || ply >= bestOpening.plyMatched)) {
        bestOpening = { eco: fenHit.eco, name: fenHit.name, pgn: fenHit.pgn, plyMatched: ply };
      }

      if (stillInBook && (inTree || sanHit || fenHit)) {
        bookPlies.add(ply);
        lastBookPly = ply;
      } else {
        stillInBook = false;
      }
    }

    return { lastBookPly, bookPlies, opening: bestOpening };
  }

  function isBookPly(historyOrSans, ply) {
    if (!ply || ply < 1) return false;
    const { bookPlies } = getBookPlies(historyOrSans);
    return bookPlies.has(ply);
  }

  // ---- DOM Updates ----

  function updateBadgeUI(info) {
    const badgeEl = document.getElementById('opening-badge');
    const ecoEl = document.getElementById('opening-eco');
    const nameEl = document.getElementById('opening-name');
    const bookPillEl = document.getElementById('opening-book-pill');

    if (!badgeEl) return;

    if (ecoEl) {
      if (info && info.eco) {
        ecoEl.textContent = info.eco;
        ecoEl.hidden = false;
      } else {
        ecoEl.textContent = '';
        ecoEl.hidden = true;
      }
    }

    if (nameEl) {
      nameEl.textContent = (info && info.name) || 'Starting Position';
      nameEl.title = (info && info.name) || '';
    }

    if (bookPillEl) {
      if (info && info.inBook) {
        bookPillEl.hidden = false;
        bookPillEl.classList.add('is-book');
        bookPillEl.title = info.transposed
          ? 'In opening book (via transposition)'
          : 'Known ECO opening book move';
      } else {
        bookPillEl.hidden = true;
        bookPillEl.classList.remove('is-book');
      }
    }

    badgeEl.dataset.status = (info && info.status) || 'start';
  }

  function updateFromBoard() {
    if (!window.KiyoBoard) return;

    const history = typeof window.KiyoBoard.getHistory === 'function'
      ? window.KiyoBoard.getHistory()
      : [];
    const ply = typeof window.KiyoBoard.getPly === 'function'
      ? window.KiyoBoard.getPly()
      : history.length;
    const fen = typeof window.KiyoBoard.getFen === 'function'
      ? window.KiyoBoard.getFen()
      : '';

    const info = detect(history, ply, fen);
    updateBadgeUI(info);
    emitChange(info);
  }

  // ---- Bootstrapping ----

  function bindBoardWhenReady(attempts = 0) {
    if (window.KiyoBoard && typeof window.KiyoBoard.onPositionChange === 'function') {
      window.KiyoBoard.onPositionChange(() => {
        updateFromBoard();
      });
      updateFromBoard();
      return;
    }
    if (attempts < 100) {
      setTimeout(() => bindBoardWhenReady(attempts + 1), 50);
    }
  }

  const readyPromise = loadAllTsvFiles();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bindBoardWhenReady());
  } else {
    bindBoardWhenReady();
  }

  // ---- Public API ----

  window.KiyoOpenings = {
    ready: readyPromise,
    isReady: () => isLoaded,
    isFenIndexReady: () => fenIndexed,
    detect,
    lookupFen,
    getBookPlies,
    isBookPly,
    getCurrent: () => currentOpening,
    refresh: updateFromBoard,
    onChange: (cb) => {
      if (typeof cb === 'function') listeners.add(cb);
      return () => listeners.delete(cb);
    }
  };
})();
