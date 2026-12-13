# ♞ Kiyo's Chess World

A free, calm, zero-limit chess analysis and training web app running 100% client-side in your browser — powered by **Stockfish 19 Lite (WASM)**, no accounts, no paywalls, and no servers required.

🔗 **Live App:** [kiyolog010.github.io/kiyos-chess-world](https://kiyolog010.github.io/kiyos-chess-world/)

---

## Features

### Board & Experience
- **Zero-Lag Interactive Board:** Smooth GPU-accelerated drag-and-drop and click-to-move powered by `chess.js`, with in-place square patching for instant piece drops.
- **Calm Matte Themes:** Switch between **Soft Matte Beige** and **Cozy Dark Espresso** UI modes, paired with 5 saved board palettes (**Classic Wood**, **Matte Olive**, **Deep Burgundy**, **Classic Green**, and **Matte Charcoal**).
- **Tactile Board Acoustics:** Pure Web Audio API synthesized wooden move, capture, castle, check, promotion, and navigation sounds.
- **Smart Visuals:** Straight and rounded L-shaped knight arrows, rank badges, and high-contrast SVG classification stamps.

### Stockfish 19 Live Analysis
- **Hero Best Move Display:** Glanceable top-move card showing the moving piece, SAN notation, and evaluation pill.
- **Multi-PV & Depth Control:** Adjustable depth (`10–24`) plus a `+3` depth boost button, expandable Top-3 continuations, and a 500-position transposition cache.
- **Human Moves Mode:** Toggle between full Stockfish 19 strength and realistic human-level suggestions (`1000–2000 Elo`).

### Openings, Import & Game Review
- **Local ECO Opening Book:** Instant opening name, ECO code, and `Book` move tagging (including background FEN transposition detection) via local Lichess ECO TSV data.
- **Game Importer:** Paste any PGN/FEN or fetch recent games directly from **Chess.com** and **Lichess** archives.
- **Live Move Grading & Full Game Review:** Automatic per-move badges as you play, plus full-game scans (`D10 / D12 / D15`) with player accuracy %, an interactive scrubbable evaluation graph, key-moment navigation, and full move classification tallies (`!!`, `!`, `★`, `✓`, `•`, Book, `?!`, `?`, `??`).

### Practice, Setup & Library
- **Play vs Stockfish (`800–2600 Elo`):** Blind-mode bot matches from a fresh game or any board position, with Chess.com-style smart back/forward navigation, Takeback, Hints, and one-click post-game review.
- **Retry Mistakes Drill:** Automatically turns blunders and mistakes from your reviewed games into interactive puzzles with Stockfish verification for strong alternative moves.
- **Board Setup Editor:** Click-or-drag piece painter, right-click erase, auto-synced castling rights, live Stockfish-safe FEN validation, and direct launch into Analysis or Play vs Bot.
- **Annotated PGN Export:** Copy or download `.pgn` files complete with headers, ECO tags, accuracy scores, move symbols, `[%eval]` tags, and coach comments.
- **Saved Games Library:** Bookmark games and custom positions locally in `localStorage` with search, filters, favorites (`★`), custom notes, and full JSON backup/restore.

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `←` / `→` | Step backward / forward |
| `Home` / `End` | Jump to start / latest move |
| `F` | Flip board |
| `Esc` | Close active modal |

---

## Project Structure

```text
kiyos-chess-world/
├── index.html          # 3-column workspace & modals
├── style.css           # Matte Beige / Cozy Dark themes & component styles
├── data/               # Local ECO opening TSV datasets (a.tsv – e.tsv)
├── engine/             # Stockfish 19 Lite WASM worker & binary
└── js/
    ├── board.js        # Interactive board, O(1) rendering & L-shaped arrows
    ├── engine.js       # Stockfish 19 controller, Hero card & Human mode
    ├── openings.js     # ECO opening detector & background FEN indexer
    ├── import.js       # PGN/FEN, Chess.com & Lichess importer
    ├── review.js       # Live move grading & Full Game Review engine
    ├── trainer.js      # Play vs Stockfish bot & Retry Mistakes drill
    ├── editor.js       # Interactive Board Setup Editor
    ├── export.js       # Annotated PGN builder & exporter
    ├── library.js      # Saved Games Library & JSON backup/restore
    └── sounds.js       # Web Audio API wooden board sound synthesizer
