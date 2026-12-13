/* ============================================================================
   Kiyo's Chess World — js/export.js
   Phase 5.2: Annotated PGN Export
     - Full PGN headers (Players, Ratings, ECO, Opening, Accuracy, Custom FEN)
     - Optional Game Review symbols (!!, !, ?!, ?, ??), [%eval] & coach notes
     - Live preview modal with 1-click Copy PGN & Download .pgn file
   Exposes: window.KiyoExport
   ============================================================================ */

(function () {
  'use strict';

  const DEFAULT_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const CLASS_SYMBOL = {
    brilliant: '!!',
    great: '!',
    inaccuracy: '?!',
    mistake: '?',
    blunder: '??'
  };

  const CLASS_LABEL = {
    brilliant: 'Brilliant',
    great: 'Great',
    best: 'Best',
    excellent: 'Excellent',
    good: 'Good',
    book: 'Book',
    inaccuracy: 'Inaccuracy',
    mistake: 'Mistake',
    blunder: 'Blunder'
  };

  let modalEl = null;
  let isOpen = false;
  let currentPgn = '';
  let lastMatchedReport = null;

  // Export options
  const opts = {
    headers: true,
    symbols: true,
    evals: true,
    comments: true
  };

  // ---- Helpers ----

  function todayPgnDate() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}.${m}.${day}`;
  }

  function sanitizeHeaderVal(val) {
    return String(val == null ? '' : val).replace(/["\r\n]/g, '').trim();
  }

  function sanitizeComment(val) {
    return String(val == null ? '' : val).replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
  }

  function formatPgnEvalTag(ev) {
    if (!ev) return '';
    if (ev.type === 'mate') {
      if (!ev.value) return '';
      return ev.value > 0 ? `[%eval #${ev.value}]` : `[%eval #-${Math.abs(ev.value)}]`;
    }
    const pawns = (ev.value || 0) / 100;
    return `[%eval ${pawns.toFixed(2)}]`;
  }

  function formatPgnDateFromMeta(metaDate) {
    if (!metaDate) return todayPgnDate();
    if (/^\d{4}\.\d{2}\.\d{2}$/.test(metaDate)) return metaDate;
    const d = new Date(metaDate);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}.${m}.${day}`;
    }
    return todayPgnDate();
  }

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

  function detectFinalResult(history, startFen, meta) {
    if (typeof window.Chess === 'function') {
      try {
        const g = new window.Chess(startFen);
        for (let i = 0; i < history.length; i++) {
          g.move({
            from: history[i].from,
            to: history[i].to,
            promotion: history[i].promotion
          });
        }
        if (g.isCheckmate()) {
          return g.turn() === 'w' ? '0-1' : '1-0';
        }
        if (g.isDraw()) {
          return '1/2-1/2';
        }
      } catch (_) {}
    }

    if (meta && meta.type === 'pgn' && meta.result && meta.result !== '*') {
      return meta.result;
    }
    return '*';
  }

  function detectOpeningMeta(history, startFen, report) {
    if (report && report.opening && report.opening.name) {
      return report.opening;
    }
    if (startFen === DEFAULT_FEN && window.KiyoOpenings) {
      if (typeof window.KiyoOpenings.getBookPlies === 'function' && history.length) {
        const bp = window.KiyoOpenings.getBookPlies(history);
        if (bp && bp.opening && bp.opening.name) return bp.opening;
      }
      if (typeof window.KiyoOpenings.detect === 'function' && history.length) {
        const info = window.KiyoOpenings.detect(history, history.length);
        if (info && info.eco && info.name) return info;
      }
    }
    return null;
  }

  function wrapPgnTokens(tokens, maxLineLen = 80) {
    const lines = [];
    let current = '';

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok) continue;
      if (!current) {
        current = tok;
      } else if (current.length + 1 + tok.length <= maxLineLen) {
        current += ' ' + tok;
      } else {
        lines.push(current);
        current = tok;
      }
    }
    if (current) lines.push(current);
    return lines.join('\n');
  }

  // ---- Core PGN Builder ----

  function buildAnnotatedPgn(customOpts) {
    const settings = Object.assign({}, opts, customOpts || {});
    const history = window.KiyoBoard && typeof window.KiyoBoard.getHistory === 'function'
      ? window.KiyoBoard.getHistory()
      : [];
    const startFen = window.KiyoBoard && typeof window.KiyoBoard.getStartFen === 'function'
      ? window.KiyoBoard.getStartFen()
      : DEFAULT_FEN;
    const isCustomStart = startFen !== DEFAULT_FEN;

    const meta = window.KiyoImport && typeof window.KiyoImport.getGameMeta === 'function'
      ? window.KiyoImport.getGameMeta()
      : null;

    const report = getMatchingReviewReport(history, startFen);
    lastMatchedReport = report;

    const result = detectFinalResult(history, startFen, meta);
    const opening = detectOpeningMeta(history, startFen, report);

    const whiteName = (meta && meta.type === 'pgn' && meta.white) ? meta.white : 'White';
    const blackName = (meta && meta.type === 'pgn' && meta.black) ? meta.black : 'Black';

    const headerLines = [];
    if (settings.headers) {
      const eventName = (meta && meta.event) || (isCustomStart ? 'Custom Position' : "Kiyo's Chess World Analysis");
      headerLines.push(`[Event "${sanitizeHeaderVal(eventName)}"]`);
      headerLines.push(`[Site "Kiyo's Chess World"]`);
      headerLines.push(`[Date "${formatPgnDateFromMeta(meta && meta.date)}"]`);
      headerLines.push(`[White "${sanitizeHeaderVal(whiteName)}"]`);
      headerLines.push(`[Black "${sanitizeHeaderVal(blackName)}"]`);
      headerLines.push(`[Result "${sanitizeHeaderVal(result)}"]`);

      if (meta && meta.type === 'pgn' && meta.whiteElo) {
        headerLines.push(`[WhiteElo "${sanitizeHeaderVal(meta.whiteElo)}"]`);
      }
      if (meta && meta.type === 'pgn' && meta.blackElo) {
        headerLines.push(`[BlackElo "${sanitizeHeaderVal(meta.blackElo)}"]`);
      }
      if (meta && meta.timeControl) {
        headerLines.push(`[TimeControl "${sanitizeHeaderVal(meta.timeControl)}"]`);
      }
      if (opening && opening.eco) {
        headerLines.push(`[ECO "${sanitizeHeaderVal(opening.eco)}"]`);
      }
      if (opening && opening.name) {
        headerLines.push(`[Opening "${sanitizeHeaderVal(opening.name)}"]`);
      }
      if (report) {
        headerLines.push(`[WhiteAccuracy "${report.whiteAccuracy.toFixed(1)}%"]`);
        headerLines.push(`[BlackAccuracy "${report.blackAccuracy.toFixed(1)}%"]`);
      }
      if (isCustomStart) {
        headerLines.push(`[SetUp "1"]`);
        headerLines.push(`[FEN "${sanitizeHeaderVal(startFen)}"]`);
      }
    }

    // Build movetext tokens
    const fenParts = startFen.trim().split(/\s+/);
    let turn = fenParts[1] === 'b' ? 'b' : 'w';
    let fullmove = parseInt(fenParts[5], 10) || 1;
    let needBlackNum = false;

    const tokens = [];

    if (report && settings.comments && settings.headers) {
      tokens.push(
        `{ Game Review (Depth ${report.depth}) — ${sanitizeComment(whiteName)}: ${report.whiteAccuracy.toFixed(1)}%, ${sanitizeComment(blackName)}: ${report.blackAccuracy.toFixed(1)}% }`
      );
      needBlackNum = true;
    }

    for (let i = 0; i < history.length; i++) {
      const m = history[i];
      const graded = report ? report.moves[i] : null;

      if (turn === 'w') {
        tokens.push(`${fullmove}.`);
      } else if (i === 0 || needBlackNum) {
        tokens.push(`${fullmove}...`);
      }
      needBlackNum = false;

      let sanToken = m.san;
      if (graded && settings.symbols && CLASS_SYMBOL[graded.classification]) {
        sanToken += CLASS_SYMBOL[graded.classification];
      }
      tokens.push(sanToken);

      if (graded && (settings.evals || settings.comments)) {
        const commentParts = [];

        if (settings.evals && graded.evalAfter) {
          const evalTag = formatPgnEvalTag(graded.evalAfter);
          if (evalTag) commentParts.push(evalTag);
        }

        if (settings.comments) {
          const cls = graded.classification;
          const isNotable = cls === 'brilliant' || cls === 'great' || cls === 'inaccuracy' || cls === 'mistake' || cls === 'blunder';
          if (isNotable) {
            const label = CLASS_LABEL[cls] || cls;
            const detail = graded.reason ? `${label}. ${graded.reason}.` : `${label}.`;
            commentParts.push(sanitizeComment(detail));
          } else if (cls === 'book' && i === history.length - 1) {
            commentParts.push('Book.');
          }
        }

        if (commentParts.length) {
          tokens.push(`{ ${commentParts.join(' ')} }`);
          if (turn === 'w') needBlackNum = true;
        }
      }

      if (turn === 'w') {
        turn = 'b';
      } else {
        turn = 'w';
        fullmove++;
      }
    }

    tokens.push(result);

    const moveText = wrapPgnTokens(tokens, 80);
    if (headerLines.length) {
      return `${headerLines.join('\n')}\n\n${moveText}\n`;
    }
    return `${moveText}\n`;
  }

  function buildSuggestedFilename() {
    const meta = window.KiyoImport && typeof window.KiyoImport.getGameMeta === 'function'
      ? window.KiyoImport.getGameMeta()
      : null;

    const cleanSlug = (str) =>
      String(str || '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 28);

    const dateStamp = todayPgnDate().replace(/\./g, '-');
    if (meta && meta.type === 'pgn' && (meta.white || meta.black)) {
      const w = cleanSlug(meta.white || 'White') || 'White';
      const b = cleanSlug(meta.black || 'Black') || 'Black';
      return `${w}_vs_${b}_${dateStamp}.pgn`;
    }
    return `Kiyos_Chess_World_${dateStamp}.pgn`;
  }

  // ---- Modal UI ----

  function ensureModal() {
    if (modalEl) return modalEl;

    const backdrop = document.createElement('div');
    backdrop.id = 'export-modal';
    backdrop.className = 'kiyo-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'export-modal-title');
    backdrop.hidden = true;

    backdrop.innerHTML = `
      <div class="kiyo-modal-card exp-modal-card">
        <div class="kiyo-modal-header ed-modal-header">
          <div>
            <h2 id="export-modal-title" class="kiyo-modal-title">Export Annotated PGN</h2>
            <p class="kiyo-modal-subtitle">Copy or download your game with headers, evaluations, and review notes.</p>
          </div>
          <button type="button" id="exp-close-btn" class="kiyo-modal-close" aria-label="Close export modal">×</button>
        </div>

        <div class="kiyo-modal-body exp-body">
          <div id="exp-review-banner" class="exp-review-banner"></div>

          <div class="exp-options-grid">
            <label class="tr-check-label">
              <input type="checkbox" id="exp-opt-headers" checked />
              <span>Headers &amp; ECO</span>
            </label>
            <label class="tr-check-label">
              <input type="checkbox" id="exp-opt-symbols" checked />
              <span>Move Symbols (!!, ?, ??)</span>
            </label>
            <label class="tr-check-label">
              <input type="checkbox" id="exp-opt-evals" checked />
              <span>Engine [%eval] Tags</span>
            </label>
            <label class="tr-check-label">
              <input type="checkbox" id="exp-opt-comments" checked />
              <span>Best-Move Notes</span>
            </label>
          </div>

          <label for="exp-pgn-preview" class="kiyo-field-label">PGN Preview</label>
          <textarea id="exp-pgn-preview" class="kiyo-pgn-textarea exp-preview" rows="11" readonly spellcheck="false"></textarea>

          <div id="exp-status" class="kiyo-import-status" hidden></div>

          <div class="exp-actions">
            <button type="button" id="exp-copy-btn" class="kiyo-btn-secondary">Copy PGN</button>
            <button type="button" id="exp-download-btn" class="kiyo-btn-primary">Download .pgn</button>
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
    const el = document.getElementById('exp-status');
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

  function refreshPreview() {
    currentPgn = buildAnnotatedPgn();
    const preview = document.getElementById('exp-pgn-preview');
    if (preview) preview.value = currentPgn;

    const banner = document.getElementById('exp-review-banner');
    const hasReview = Boolean(lastMatchedReport);
    const historyLen = window.KiyoBoard ? window.KiyoBoard.getHistory().length : 0;

    // Disable review-only checkboxes cleanly when no review report matches
    ['exp-opt-symbols', 'exp-opt-evals', 'exp-opt-comments'].forEach((id) => {
      const cb = document.getElementById(id);
      if (cb) cb.disabled = !hasReview;
    });

    if (banner) {
      if (hasReview) {
        banner.dataset.state = 'ready';
        banner.innerHTML =
          `<span>Full Game Review attached (Depth ${lastMatchedReport.depth} · White ${lastMatchedReport.whiteAccuracy.toFixed(1)}% / Black ${lastMatchedReport.blackAccuracy.toFixed(1)}%).</span>`;
      } else if (historyLen === 0) {
        banner.dataset.state = 'info';
        banner.innerHTML =
          `<span>No moves played yet — exporting current board FEN header. Play or import a game for full movetext.</span>`;
      } else {
        banner.dataset.state = 'hint';
        banner.innerHTML =
          `<span>Clean PGN ready. Run <strong>Review Game</strong> first if you also want <code>!!</code>/<code>??</code> symbols and Stockfish <code>[%eval]</code> tags.</span>`;
      }
    }
  }

  function wireModalEvents() {
    const closeBtn = document.getElementById('exp-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', close);

    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) close();
    });

    const optMap = [
      ['exp-opt-headers', 'headers'],
      ['exp-opt-symbols', 'symbols'],
      ['exp-opt-evals', 'evals'],
      ['exp-opt-comments', 'comments']
    ];

    optMap.forEach(([id, key]) => {
      const cb = document.getElementById(id);
      if (cb) {
        cb.addEventListener('change', () => {
          opts[key] = cb.checked;
          refreshPreview();
        });
      }
    });

    const copyBtn = document.getElementById('exp-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(currentPgn);
          const prev = copyBtn.textContent;
          copyBtn.textContent = 'Copied!';
          setStatus('PGN copied to clipboard!', 'success');
          setTimeout(() => {
            copyBtn.textContent = prev;
          }, 1400);
        } catch (_) {
          const preview = document.getElementById('exp-pgn-preview');
          if (preview) {
            preview.select();
            setStatus('Selected text — press Ctrl+C to copy.', 'info');
          }
        }
      });
    }

    const downloadBtn = document.getElementById('exp-download-btn');
    if (downloadBtn) {
      downloadBtn.addEventListener('click', () => {
        const filename = buildSuggestedFilename();
        const blob = new Blob([currentPgn], { type: 'application/x-chess-pgn;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus(`Downloaded ${filename}`, 'success');
      });
    }
  }

  function open() {
    ensureModal();
    setStatus('');
    refreshPreview();
    modalEl.hidden = false;
    modalEl.classList.add('is-open');
    document.body.classList.add('kiyo-modal-open');
    isOpen = true;
  }

  function close() {
    if (!modalEl) return;
    isOpen = false;
    modalEl.classList.remove('is-open');
    modalEl.hidden = true;
    document.body.classList.remove('kiyo-modal-open');
  }

  function wireTriggers() {
    document.querySelectorAll('#btn-export-pgn, [data-open-export]').forEach((btn) => {
      btn.addEventListener('click', () => open());
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireTriggers);
  } else {
    wireTriggers();
  }

  window.KiyoExport = {
    open,
    close,
    buildPgn: buildAnnotatedPgn
  };
})();
