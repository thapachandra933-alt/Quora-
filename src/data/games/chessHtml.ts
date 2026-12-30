export const CHESS_GAME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Chess Master — SparkAI Games</title>
  <style>
    :root {
      --bg: #0f172a;
      --panel: #1e293b;
      --panel-2: #0b1322;
      --border: #334155;
      --text: #f8fafc;
      --muted: #94a3b8;
      --light-sq: #f1d9b5;
      --dark-sq: #b58863;
      --accent: #2563eb;
      --good: #10b981;
      --danger: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: var(--bg);
      color: var(--text);
      padding: 14px;
      display: flex;
      justify-content: center;
      align-items: flex-start;
    }
    .app {
      width: 100%;
      max-width: 980px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 290px;
      gap: 16px;
      align-items: start;
    }
    @media (max-width: 820px) {
      .app { grid-template-columns: 1fr; }
    }
    .board-card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 14px;
    }
    .top-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 12px;
    }
    .title {
      font-size: 16px;
      font-weight: 700;
      margin: 0;
    }
    .status-line {
      font-size: 13px;
      font-weight: 600;
      color: #cbd5e1;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .status-line.check { color: #fca5a5; }
    .status-line.win { color: #6ee7b7; }
    .board-wrap {
      position: relative;
      width: 100%;
      max-width: 520px;
      margin: 0 auto;
      aspect-ratio: 1 / 1;
      border-radius: 8px;
      overflow: hidden;
      border: 2px solid #475569;
      user-select: none;
      -webkit-tap-highlight-color: transparent;
    }
    .board {
      display: grid;
      grid-template-columns: repeat(8, 1fr);
      grid-template-rows: repeat(8, 1fr);
      width: 100%;
      height: 100%;
    }
    .sq {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 0;
      padding: 0;
      cursor: pointer;
      font-size: clamp(24px, 5.2vw, 44px);
      line-height: 1;
      transition: transform 80ms ease;
    }
    .sq.light { background: var(--light-sq); }
    .sq.dark { background: var(--dark-sq); }
    .sq.last-from, .sq.last-to { box-shadow: inset 0 0 0 999px rgba(245, 158, 11, 0.28); }
    .sq.selected { box-shadow: inset 0 0 0 999px rgba(37, 99, 235, 0.42); }
    .sq.in-check { box-shadow: inset 0 0 0 999px rgba(239, 68, 68, 0.55); }
    .sq .piece {
      position: relative;
      z-index: 2;
      pointer-events: none;
      line-height: 1;
    }
    .sq .piece.white {
      color: #ffffff;
      text-shadow: 0 1px 2px rgba(15, 23, 42, 0.9), 0 0 1px rgba(15, 23, 42, 0.95);
    }
    .sq .piece.black {
      color: #0f172a;
      text-shadow: 0 1px 1px rgba(255, 255, 255, 0.28);
    }
    .sq .coord-rank {
      position: absolute;
      top: 2px;
      left: 3px;
      font-size: 10px;
      font-weight: 700;
      opacity: 0.72;
      pointer-events: none;
    }
    .sq .coord-file {
      position: absolute;
      bottom: 2px;
      right: 3px;
      font-size: 10px;
      font-weight: 700;
      opacity: 0.72;
      pointer-events: none;
    }
    .sq.light .coord-rank, .sq.light .coord-file { color: #785437; }
    .sq.dark .coord-rank, .sq.dark .coord-file { color: #f6e6cf; }
    .sq .dot {
      position: absolute;
      z-index: 1;
      width: 28%;
      height: 28%;
      border-radius: 50%;
      background: rgba(15, 23, 42, 0.34);
      pointer-events: none;
    }
    .sq .ring {
      position: absolute;
      z-index: 1;
      width: 84%;
      height: 84%;
      border-radius: 50%;
      border: 4px solid rgba(15, 23, 42, 0.38);
      pointer-events: none;
    }
    .promo-overlay {
      position: absolute;
      inset: 0;
      z-index: 20;
      background: rgba(15, 23, 42, 0.8);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .promo-overlay.open { display: flex; }
    .promo-box {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px;
      text-align: center;
      width: 100%;
      max-width: 280px;
    }
    .promo-title { font-size: 14px; font-weight: 700; margin-bottom: 10px; }
    .promo-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    .promo-btn {
      border: 1px solid var(--border);
      background: var(--panel-2);
      color: var(--text);
      border-radius: 10px;
      padding: 10px 4px;
      font-size: 28px;
      cursor: pointer;
    }
    .promo-btn:hover { border-color: var(--accent); background: #172554; }
    .side-card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .controls-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    label.field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 11px;
      color: var(--muted);
      font-weight: 600;
    }
    select, button.btn {
      border: 1px solid var(--border);
      background: var(--panel-2);
      color: var(--text);
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    button.btn:hover { background: #172554; border-color: #475569; }
    button.btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    button.btn.primary:hover { background: #1d4ed8; }
    button.btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .captured-box {
      border: 1px solid var(--border);
      background: var(--panel-2);
      border-radius: 10px;
      padding: 8px 10px;
      font-size: 12px;
    }
    .cap-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 22px;
      gap: 6px;
    }
    .cap-pieces { letter-spacing: 1px; font-size: 15px; }
    .cap-adv { font-family: ui-monospace, monospace; font-size: 11px; color: var(--good); }
    .moves-box {
      border: 1px solid var(--border);
      background: var(--panel-2);
      border-radius: 10px;
      padding: 8px 10px;
      max-height: 220px;
      overflow-y: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
    }
    .move-row {
      display: grid;
      grid-template-columns: 28px 1fr 1fr;
      gap: 6px;
      padding: 2px 0;
    }
    .move-num { color: var(--muted); }
    .empty-moves { color: var(--muted); font-family: system-ui, sans-serif; font-size: 12px; }
  </style>
</head>
<body>
  <div class="app">
    <section class="board-card">
      <div class="top-bar">
        <h1 class="title">Chess Master</h1>
        <div id="statusLine" class="status-line">White to move</div>
      </div>
      <div class="board-wrap">
        <div id="board" class="board" role="grid" aria-label="Chessboard"></div>
        <div id="promoOverlay" class="promo-overlay">
          <div class="promo-box">
            <div class="promo-title">Choose Promotion Piece</div>
            <div id="promoGrid" class="promo-grid"></div>
          </div>
        </div>
      </div>
    </section>

    <aside class="side-card">
      <div class="controls-grid">
        <label class="field">
          Mode
          <select id="modeSelect">
            <option value="ai-easy">vs AI (Casual)</option>
            <option value="ai-smart" selected>vs AI (Smart)</option>
            <option value="pvp">2 Players (Local)</option>
          </select>
        </label>
        <label class="field">
          Your Color
          <select id="sideSelect">
            <option value="w" selected>Play White</option>
            <option value="b">Play Black</option>
          </select>
        </label>
      </div>

      <div class="controls-grid">
        <button id="newGameBtn" class="btn primary" type="button">New Game</button>
        <button id="undoBtn" class="btn" type="button">Undo Move</button>
        <button id="flipBtn" class="btn" type="button">Flip Board</button>
        <button id="soundBtn" class="btn" type="button">Sound: On</button>
      </div>

      <div class="captured-box">
        <div class="cap-row">
          <span class="cap-pieces" id="capWhite"></span>
          <span class="cap-adv" id="advWhite"></span>
        </div>
        <div class="cap-row">
          <span class="cap-pieces" id="capBlack"></span>
          <span class="cap-adv" id="advBlack"></span>
        </div>
      </div>

      <div>
        <div style="font-size:11px;font-weight:600;color:var(--muted);margin-bottom:6px;">Move History</div>
        <div id="movesBox" class="moves-box">
          <div class="empty-moves">Make a move to start the match.</div>
        </div>
      </div>
    </aside>
  </div>

  <script>
    (() => {
      const GLYPHS = {
        wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
        bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟'
      };
      const VALS = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };
      const MAT_PTS = { P: 1, N: 3, B: 3, R: 5, Q: 9 };
      const PST_P = [
        0,0,0,0,0,0,0,0,
        50,50,50,50,50,50,50,50,
        10,10,20,30,30,20,10,10,
        5,5,10,25,25,10,5,5,
        0,0,0,22,22,0,0,0,
        5,-5,-10,0,0,-10,-5,5,
        5,10,10,-20,-20,10,10,5,
        0,0,0,0,0,0,0,0
      ];
      const PST_N = [
        -50,-40,-30,-30,-30,-30,-40,-50,
        -40,-20,0,0,0,0,-20,-40,
        -30,0,10,15,15,10,0,-30,
        -30,5,15,20,20,15,5,-30,
        -30,0,15,20,20,15,0,-30,
        -30,5,10,15,15,10,5,-30,
        -40,-20,0,5,5,0,-20,-40,
        -50,-40,-30,-30,-30,-30,-40,-50
      ];
      const PST_B = [
        -20,-10,-10,-10,-10,-10,-10,-20,
        -10,0,0,0,0,0,0,-10,
        -10,0,8,10,10,8,0,-10,
        -10,5,5,10,10,5,5,-10,
        -10,0,10,10,10,10,0,-10,
        -10,10,10,10,10,10,10,-10,
        -10,5,0,0,0,0,5,-10,
        -20,-10,-10,-10,-10,-10,-10,-20
      ];

      let soundOn = true;
      let audioCtx = null;
      function beep(freq, dur, type) {
        if (!soundOn) return;
        try {
          audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
          const o = audioCtx.createOscillator();
          const g = audioCtx.createGain();
          o.type = type || 'sine';
          o.frequency.value = freq;
          g.gain.setValueAtTime(0.08, audioCtx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
          o.connect(g);
          g.connect(audioCtx.destination);
          o.start();
          o.stop(audioCtx.currentTime + dur);
        } catch {}
      }

      const boardEl = document.getElementById('board');
      const statusEl = document.getElementById('statusLine');
      const movesEl = document.getElementById('movesBox');
      const capWhiteEl = document.getElementById('capWhite');
      const capBlackEl = document.getElementById('capBlack');
      const advWhiteEl = document.getElementById('advWhite');
      const advBlackEl = document.getElementById('advBlack');
      const modeSelect = document.getElementById('modeSelect');
      const sideSelect = document.getElementById('sideSelect');
      const promoOverlay = document.getElementById('promoOverlay');
      const promoGrid = document.getElementById('promoGrid');
      const undoBtn = document.getElementById('undoBtn');

      let state = null;
      let history = [];
      let selected = null;
      let legalForSelected = [];
      let flipped = false;
      let pendingPromo = null;
      let aiTimer = null;

      function initState() {
        return {
          board: [
            'bR','bN','bB','bQ','bK','bB','bN','bR',
            'bP','bP','bP','bP','bP','bP','bP','bP',
            null,null,null,null,null,null,null,null,
            null,null,null,null,null,null,null,null,
            null,null,null,null,null,null,null,null,
            null,null,null,null,null,null,null,null,
            'wP','wP','wP','wP','wP','wP','wP','wP',
            'wR','wN','wB','wQ','wK','wB','wN','wR'
          ],
          turn: 'w',
          castling: { wK: true, wQ: true, bK: true, bQ: true },
          ep: -1,
          halfmove: 0,
          lastFrom: -1,
          lastTo: -1,
          moves: [],
          capturedByW: [],
          capturedByB: [],
          gameOver: null
        };
      }

      function cloneState(s) {
        return {
          board: s.board.slice(),
          turn: s.turn,
          castling: { ...s.castling },
          ep: s.ep,
          halfmove: s.halfmove,
          lastFrom: s.lastFrom,
          lastTo: s.lastTo,
          moves: s.moves.slice(),
          capturedByW: s.capturedByW.slice(),
          capturedByB: s.capturedByB.slice(),
          gameOver: s.gameOver
        };
      }

      const rc = (idx) => [idx >> 3, idx & 7];
      const idxOf = (r, c) => (r << 3) | c;
      const onBoard = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
      const alg = (idx) => 'abcdefgh'[idx & 7] + (8 - (idx >> 3));

      function isAttacked(board, sq, byColor) {
        const [r, c] = rc(sq);
        const pawnDir = byColor === 'w' ? 1 : -1;
        for (const dc of [-1, 1]) {
          const pr = r + pawnDir, pc = c + dc;
          if (onBoard(pr, pc) && board[idxOf(pr, pc)] === byColor + 'P') return true;
        }
        const kn = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
        for (const [dr, dc] of kn) {
          const nr = r + dr, nc = c + dc;
          if (onBoard(nr, nc) && board[idxOf(nr, nc)] === byColor + 'N') return true;
        }
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const kr = r + dr, kc = c + dc;
            if (onBoard(kr, kc) && board[idxOf(kr, kc)] === byColor + 'K') return true;
          }
        }
        const diag = [[-1,-1],[-1,1],[1,-1],[1,1]];
        for (const [dr, dc] of diag) {
          let rr = r + dr, cc = c + dc;
          while (onBoard(rr, cc)) {
            const p = board[idxOf(rr, cc)];
            if (p) {
              if (p === byColor + 'B' || p === byColor + 'Q') return true;
              break;
            }
            rr += dr; cc += dc;
          }
        }
        const ortho = [[-1,0],[1,0],[0,-1],[0,1]];
        for (const [dr, dc] of ortho) {
          let rr = r + dr, cc = c + dc;
          while (onBoard(rr, cc)) {
            const p = board[idxOf(rr, cc)];
            if (p) {
              if (p === byColor + 'R' || p === byColor + 'Q') return true;
              break;
            }
            rr += dr; cc += dc;
          }
        }
        return false;
      }

      function findKing(board, color) {
        return board.indexOf(color + 'K');
      }

      function pseudoMoves(s, color) {
        const moves = [];
        const enemy = color === 'w' ? 'b' : 'w';
        for (let i = 0; i < 64; i++) {
          const p = s.board[i];
          if (!p || p[0] !== color) continue;
          const kind = p[1];
          const [r, c] = rc(i);

          if (kind === 'P') {
            const dir = color === 'w' ? -1 : 1;
            const startRank = color === 'w' ? 6 : 1;
            const promoRank = color === 'w' ? 0 : 7;
            const f1 = idxOf(r + dir, c);
            if (onBoard(r + dir, c) && !s.board[f1]) {
              if (r + dir === promoRank) {
                for (const pr of ['Q','R','B','N']) moves.push({ from: i, to: f1, promo: pr });
              } else {
                moves.push({ from: i, to: f1 });
                const f2 = idxOf(r + dir * 2, c);
                if (r === startRank && !s.board[f2]) {
                  moves.push({ from: i, to: f2, doublePawn: true });
                }
              }
            }
            for (const dc of [-1, 1]) {
              const nr = r + dir, nc = c + dc;
              if (!onBoard(nr, nc)) continue;
              const t = idxOf(nr, nc);
              if (s.board[t] && s.board[t][0] === enemy) {
                if (nr === promoRank) {
                  for (const pr of ['Q','R','B','N']) moves.push({ from: i, to: t, promo: pr });
                } else {
                  moves.push({ from: i, to: t });
                }
              } else if (t === s.ep) {
                moves.push({ from: i, to: t, ep: true });
              }
            }
          } else if (kind === 'N') {
            for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
              const nr = r + dr, nc = c + dc;
              if (!onBoard(nr, nc)) continue;
              const t = idxOf(nr, nc);
              if (!s.board[t] || s.board[t][0] === enemy) moves.push({ from: i, to: t });
            }
          } else if (kind === 'B' || kind === 'R' || kind === 'Q') {
            const dirs =
              kind === 'B'
                ? [[-1,-1],[-1,1],[1,-1],[1,1]]
                : kind === 'R'
                  ? [[-1,0],[1,0],[0,-1],[0,1]]
                  : [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]];
            for (const [dr, dc] of dirs) {
              let rr = r + dr, cc = c + dc;
              while (onBoard(rr, cc)) {
                const t = idxOf(rr, cc);
                if (!s.board[t]) {
                  moves.push({ from: i, to: t });
                } else {
                  if (s.board[t][0] === enemy) moves.push({ from: i, to: t });
                  break;
                }
                rr += dr; cc += dc;
              }
            }
          } else if (kind === 'K') {
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (!dr && !dc) continue;
                const nr = r + dr, nc = c + dc;
                if (!onBoard(nr, nc)) continue;
                const t = idxOf(nr, nc);
                if (!s.board[t] || s.board[t][0] === enemy) moves.push({ from: i, to: t });
              }
            }
            const homeRank = color === 'w' ? 7 : 0;
            if (r === homeRank && c === 4 && !isAttacked(s.board, i, enemy)) {
              if (s.castling[color + 'K'] && !s.board[idxOf(homeRank, 5)] && !s.board[idxOf(homeRank, 6)] &&
                  s.board[idxOf(homeRank, 7)] === color + 'R' &&
                  !isAttacked(s.board, idxOf(homeRank, 5), enemy) &&
                  !isAttacked(s.board, idxOf(homeRank, 6), enemy)) {
                moves.push({ from: i, to: idxOf(homeRank, 6), castle: 'K' });
              }
              if (s.castling[color + 'Q'] && !s.board[idxOf(homeRank, 3)] && !s.board[idxOf(homeRank, 2)] &&
                  !s.board[idxOf(homeRank, 1)] && s.board[idxOf(homeRank, 0)] === color + 'R' &&
                  !isAttacked(s.board, idxOf(homeRank, 3), enemy) &&
                  !isAttacked(s.board, idxOf(homeRank, 2), enemy)) {
                moves.push({ from: i, to: idxOf(homeRank, 2), castle: 'Q' });
              }
            }
          }
        }
        return moves;
      }

      function applyMove(s, m, recordText) {
        const next = cloneState(s);
        const piece = next.board[m.from];
        const color = piece[0];
        const kind = piece[1];
        const enemy = color === 'w' ? 'b' : 'w';
        let captured = next.board[m.to];

        next.board[m.to] = m.promo ? color + m.promo : piece;
        next.board[m.from] = null;

        if (m.ep) {
          const capIdx = idxOf(rc(m.from)[0], rc(m.to)[1]);
          captured = next.board[capIdx];
          next.board[capIdx] = null;
        }
        if (m.castle === 'K') {
          const hr = color === 'w' ? 7 : 0;
          next.board[idxOf(hr, 5)] = next.board[idxOf(hr, 7)];
          next.board[idxOf(hr, 7)] = null;
        } else if (m.castle === 'Q') {
          const hr = color === 'w' ? 7 : 0;
          next.board[idxOf(hr, 3)] = next.board[idxOf(hr, 0)];
          next.board[idxOf(hr, 0)] = null;
        }

        if (kind === 'K') {
          next.castling[color + 'K'] = false;
          next.castling[color + 'Q'] = false;
        }
        if (m.from === 63 || m.to === 63) next.castling.wK = false;
        if (m.from === 56 || m.to === 56) next.castling.wQ = false;
        if (m.from === 7 || m.to === 7) next.castling.bK = false;
        if (m.from === 0 || m.to === 0) next.castling.bQ = false;

        next.ep = m.doublePawn ? idxOf((rc(m.from)[0] + rc(m.to)[0]) >> 1, rc(m.from)[1]) : -1;
        next.halfmove = (kind === 'P' || captured) ? 0 : next.halfmove + 1;
        next.lastFrom = m.from;
        next.lastTo = m.to;
        next.turn = enemy;

        if (captured) {
          if (color === 'w') next.capturedByW.push(captured);
          else next.capturedByB.push(captured);
        }

        if (recordText) {
          let note = '';
          if (m.castle === 'K') note = 'O-O';
          else if (m.castle === 'Q') note = 'O-O-O';
          else {
            const pChar = kind === 'P' ? (captured ? alg(m.from)[0] : '') : kind;
            const capChar = captured ? 'x' : '';
            const promoChar = m.promo ? '=' + m.promo : '';
            note = pChar + capChar + alg(m.to) + promoChar;
          }
          const oppMoves = legalMoves(next, enemy);
          const oppInCheck = isAttacked(next.board, findKing(next.board, enemy), color);
          if (oppInCheck) note += oppMoves.length === 0 ? '#' : '+';
          next.moves.push(note);
        }
        return next;
      }

      function legalMoves(s, color) {
        const enemy = color === 'w' ? 'b' : 'w';
        const res = [];
        for (const m of pseudoMoves(s, color)) {
          const ns = applyMove(s, m, false);
          const kIdx = findKing(ns.board, color);
          if (kIdx >= 0 && !isAttacked(ns.board, kIdx, enemy)) res.push(m);
        }
        return res;
      }

      function evaluate(s) {
        let score = 0;
        for (let i = 0; i < 64; i++) {
          const p = s.board[i];
          if (!p) continue;
          const color = p[0];
          const k = p[1];
          const idx = color === 'w' ? i : idxOf(7 - (i >> 3), i & 7);
          let val = VALS[k] || 0;
          if (k === 'P') val += PST_P[idx];
          else if (k === 'N') val += PST_N[idx];
          else if (k === 'B') val += PST_B[idx];
          score += color === 'w' ? val : -val;
        }
        return score;
      }

      function orderMoves(s, moves) {
        return moves.sort((a, b) => {
          const ca = s.board[a.to] ? (VALS[s.board[a.to][1]] || 0) : 0;
          const cb = s.board[b.to] ? (VALS[s.board[b.to][1]] || 0) : 0;
          const pa = a.promo ? 800 : 0;
          const pb = b.promo ? 800 : 0;
          return (cb + pb) - (ca + pa);
        });
      }

      function minimax(s, depth, alpha, beta, maxing) {
        const moves = legalMoves(s, s.turn);
        if (moves.length === 0) {
          const enemy = s.turn === 'w' ? 'b' : 'w';
          const inCheck = isAttacked(s.board, findKing(s.board, s.turn), enemy);
          if (inCheck) return maxing ? -90000 - depth : 90000 + depth;
          return 0;
        }
        if (depth === 0) return evaluate(s);
        orderMoves(s, moves);
        if (maxing) {
          let best = -Infinity;
          for (const m of moves) {
            const val = minimax(applyMove(s, m, false), depth - 1, alpha, beta, false);
            if (val > best) best = val;
            if (val > alpha) alpha = val;
            if (beta <= alpha) break;
          }
          return best;
        } else {
          let best = Infinity;
          for (const m of moves) {
            const val = minimax(applyMove(s, m, false), depth - 1, alpha, beta, true);
            if (val < best) best = val;
            if (val < beta) beta = val;
            if (beta <= alpha) break;
          }
          return best;
        }
      }

      function pickAiMove(s) {
        const moves = legalMoves(s, s.turn);
        if (!moves.length) return null;
        if (modeSelect.value === 'ai-easy') {
          const captures = moves.filter((m) => s.board[m.to]);
          if (captures.length && Math.random() < 0.7) {
            return captures[Math.floor(Math.random() * captures.length)];
          }
          return moves[Math.floor(Math.random() * moves.length)];
        }
        const maxing = s.turn === 'w';
        orderMoves(s, moves);
        let bestScore = maxing ? -Infinity : Infinity;
        let bestMoves = [];
        for (const m of moves) {
          const val = minimax(applyMove(s, m, false), 2, -Infinity, Infinity, !maxing);
          if (maxing ? val > bestScore : val < bestScore) {
            bestScore = val;
            bestMoves = [m];
          } else if (val === bestScore) {
            bestMoves.push(m);
          }
        }
        return bestMoves[Math.floor(Math.random() * bestMoves.length)];
      }

      function checkEndState(s) {
        const moves = legalMoves(s, s.turn);
        const enemy = s.turn === 'w' ? 'b' : 'w';
        const inCheck = isAttacked(s.board, findKing(s.board, s.turn), enemy);
        if (moves.length === 0) {
          s.gameOver = inCheck
            ? (enemy === 'w' ? 'Checkmate! White wins' : 'Checkmate! Black wins')
            : 'Stalemate! Draw';
          beep(inCheck ? 660 : 390, 0.25, 'triangle');
        } else if (s.halfmove >= 100) {
          s.gameOver = 'Draw (50-move rule)';
        }
      }

      function executeMove(m) {
        history.push(cloneState(state));
        const hadCapture = Boolean(state.board[m.to] || m.ep);
        state = applyMove(state, m, true);
        selected = null;
        legalForSelected = [];
        checkEndState(state);
        beep(hadCapture ? 290 : 480, 0.08, hadCapture ? 'sawtooth' : 'sine');
        render();
        scheduleAiTurn();
      }

      function isHumanTurn() {
        if (!state || state.gameOver) return false;
        if (modeSelect.value === 'pvp') return true;
        return state.turn === sideSelect.value;
      }

      function scheduleAiTurn() {
        if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
        if (!state || state.gameOver || modeSelect.value === 'pvp') return;
        if (state.turn !== sideSelect.value) {
          aiTimer = setTimeout(() => {
            aiTimer = null;
            const mv = pickAiMove(state);
            if (mv) executeMove(mv);
          }, 420);
        }
      }

      function openPromoDialog(candidates) {
        promoGrid.innerHTML = '';
        const color = state.turn;
        for (const m of candidates) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'promo-btn';
          btn.textContent = GLYPHS[color + m.promo];
          btn.onclick = () => {
            promoOverlay.classList.remove('open');
            pendingPromo = null;
            executeMove(m);
          };
          promoGrid.appendChild(btn);
        }
        promoOverlay.classList.add('open');
      }

      function onSquareClick(sq) {
        if (!isHumanTurn() || pendingPromo) return;
        const targets = legalForSelected.filter((m) => m.to === sq);
        if (targets.length > 0) {
          if (targets.length > 1 && targets[0].promo) {
            pendingPromo = targets;
            openPromoDialog(targets);
          } else {
            executeMove(targets[0]);
          }
          return;
        }
        const p = state.board[sq];
        if (p && p[0] === state.turn) {
          if (selected === sq) {
            selected = null;
            legalForSelected = [];
          } else {
            selected = sq;
            legalForSelected = legalMoves(state, state.turn).filter((m) => m.from === sq);
          }
        } else {
          selected = null;
          legalForSelected = [];
        }
        render();
      }

      function render() {
        boardEl.innerHTML = '';
        const enemy = state.turn === 'w' ? 'b' : 'w';
        const kingSq = findKing(state.board, state.turn);
        const inCheck = kingSq >= 0 && isAttacked(state.board, kingSq, enemy);

        for (let displayIdx = 0; displayIdx < 64; displayIdx++) {
          const dr = displayIdx >> 3;
          const dc = displayIdx & 7;
          const r = flipped ? 7 - dr : dr;
          const c = flipped ? 7 - dc : dc;
          const sq = idxOf(r, c);
          const isLight = (r + c) % 2 === 0;

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'sq ' + (isLight ? 'light' : 'dark');
          if (sq === state.lastFrom) btn.classList.add('last-from');
          if (sq === state.lastTo) btn.classList.add('last-to');
          if (sq === selected) btn.classList.add('selected');
          if (inCheck && sq === kingSq) btn.classList.add('in-check');
          btn.onclick = () => onSquareClick(sq);

          if (dc === 0) {
            const sp = document.createElement('span');
            sp.className = 'coord-rank';
            sp.textContent = String(8 - r);
            btn.appendChild(sp);
          }
          if (dr === 7) {
            const sp = document.createElement('span');
            sp.className = 'coord-file';
            sp.textContent = 'abcdefgh'[c];
            btn.appendChild(sp);
          }

          const isTarget = legalForSelected.some((m) => m.to === sq);
          if (isTarget) {
            const mark = document.createElement('span');
            mark.className = state.board[sq] ? 'ring' : 'dot';
            btn.appendChild(mark);
          }

          const p = state.board[sq];
          if (p) {
            const sp = document.createElement('span');
            sp.className = 'piece ' + (p[0] === 'w' ? 'white' : 'black');
            sp.textContent = GLYPHS[p];
            btn.appendChild(sp);
          }
          boardEl.appendChild(btn);
        }

        statusEl.className = 'status-line';
        if (state.gameOver) {
          statusEl.textContent = state.gameOver;
          statusEl.classList.add('win');
        } else {
          const turnLabel = state.turn === 'w' ? 'White' : 'Black';
          const who = modeSelect.value === 'pvp'
            ? turnLabel + ' to move'
            : state.turn === sideSelect.value
              ? 'Your turn (' + turnLabel + ')'
              : 'AI thinking (' + turnLabel + ')...';
          statusEl.textContent = inCheck ? who + ' — Check!' : who;
          if (inCheck) statusEl.classList.add('check');
        }

        const wPts = state.capturedByW.reduce((a, p) => a + (MAT_PTS[p[1]] || 0), 0);
        const bPts = state.capturedByB.reduce((a, p) => a + (MAT_PTS[p[1]] || 0), 0);
        capWhiteEl.textContent = state.capturedByW.map((p) => GLYPHS[p]).join('') || '—';
        capBlackEl.textContent = state.capturedByB.map((p) => GLYPHS[p]).join('') || '—';
        advWhiteEl.textContent = wPts > bPts ? '+' + (wPts - bPts) : '';
        advBlackEl.textContent = bPts > wPts ? '+' + (bPts - wPts) : '';

        if (state.moves.length === 0) {
          movesEl.innerHTML = '<div class="empty-moves">Make a move to start the match.</div>';
        } else {
          let html = '';
          for (let i = 0; i < state.moves.length; i += 2) {
            html += '<div class="move-row"><span class="move-num">' + ((i >> 1) + 1) + '.</span><span>' +
              state.moves[i] + '</span><span>' + (state.moves[i + 1] || '') + '</span></div>';
          }
          movesEl.innerHTML = html;
          movesEl.scrollTop = movesEl.scrollHeight;
        }
        undoBtn.disabled = history.length === 0;
      }

      function startNewGame() {
        if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
        promoOverlay.classList.remove('open');
        pendingPromo = null;
        state = initState();
        history = [];
        selected = null;
        legalForSelected = [];
        flipped = modeSelect.value !== 'pvp' && sideSelect.value === 'b';
        render();
        scheduleAiTurn();
      }

      document.getElementById('newGameBtn').onclick = startNewGame;
      modeSelect.onchange = startNewGame;
      sideSelect.onchange = startNewGame;
      document.getElementById('flipBtn').onclick = () => { flipped = !flipped; render(); };
      document.getElementById('soundBtn').onclick = (e) => {
        soundOn = !soundOn;
        e.currentTarget.textContent = soundOn ? 'Sound: On' : 'Sound: Off';
      };
      undoBtn.onclick = () => {
        if (!history.length) return;
        if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
        if (modeSelect.value !== 'pvp' && history.length >= 2 && state.turn === sideSelect.value) {
          history.pop();
          state = history.pop();
        } else {
          state = history.pop();
        }
        selected = null;
        legalForSelected = [];
        render();
        scheduleAiTurn();
      };

      startNewGame();
    })();
  </script>
</body>
</html>`;
