export const CONNECT4_GAME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Connect 4 — SparkAI Games</title>
  <style>
    * { box-sizing: border-box; }
    body { margin:0; min-height:100vh; font-family:system-ui,-apple-system,sans-serif; background:#0f172a; color:#f8fafc; padding:16px; display:flex; justify-content:center; align-items:flex-start; }
    .card { width:100%; max-width:520px; background:#1e293b; border:1px solid #334155; border-radius:16px; padding:16px; }
    .head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; }
    h1 { margin:0; font-size:17px; }
    .status { font-size:13px; font-weight:700; color:#e2e8f0; }
    .bar { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px; align-items:center; justify-content:space-between; }
    select, button { border:1px solid #334155; background:#0b1322; color:#f8fafc; border-radius:8px; padding:7px 11px; font-size:12px; font-weight:600; cursor:pointer; }
    button.primary { background:#2563eb; border-color:#2563eb; }
    .scores { font-size:12px; color:#94a3b8; font-variant-numeric:tabular-nums; }
    .rack { background:#1d4ed8; padding:10px; border-radius:14px; display:grid; grid-template-columns:repeat(7,1fr); gap:8px; border:2px solid #1e40af; }
    .slot { aspect-ratio:1/1; border-radius:50%; background:#0f172a; border:0; cursor:pointer; padding:0; transition:transform 120ms ease, box-shadow 120ms ease; }
    .slot:hover { transform:scale(1.04); }
    .slot.p1 { background:#ef4444; box-shadow:inset 0 -3px 0 rgba(0,0,0,.25); }
    .slot.p2 { background:#facc15; box-shadow:inset 0 -3px 0 rgba(0,0,0,.25); }
    .slot.win { box-shadow:0 0 0 3px #ffffff, 0 0 12px rgba(255,255,255,.7); }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      <h1>Connect 4</h1>
      <div id="status" class="status">Red's turn (You)</div>
    </div>
    <div class="bar">
      <div style="display:flex;gap:8px;">
        <select id="mode">
          <option value="ai" selected>vs AI Bot</option>
          <option value="pvp">2 Players</option>
        </select>
        <button id="resetBtn" class="primary" type="button">New Round</button>
      </div>
      <div id="scores" class="scores">Red 0 · Yellow 0</div>
    </div>
    <div id="rack" class="rack" role="grid" aria-label="Connect 4 board"></div>
  </div>
  <script>
    (() => {
      const ROWS = 6, COLS = 7;
      let grid = [], turn = 1, over = false, timer = null, winSet = new Set();
      const score = JSON.parse(localStorage.getItem('spark_c4_score') || '{"1":0,"2":0}');
      const rack = document.getElementById('rack');
      const statusEl = document.getElementById('status');
      const scoresEl = document.getElementById('scores');
      const modeEl = document.getElementById('mode');

      function init() {
        if (timer) { clearTimeout(timer); timer = null; }
        grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
        turn = 1; over = false; winSet = new Set();
        render();
      }
      function dropRow(g, c) {
        for (let r = ROWS - 1; r >= 0; r--) if (!g[r][c]) return r;
        return -1;
      }
      function findWin(g, p) {
        const dirs = [[0,1],[1,0],[1,1],[1,-1]];
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            if (g[r][c] !== p) continue;
            for (const [dr, dc] of dirs) {
              const cells = [[r,c]];
              for (let k = 1; k < 4; k++) {
                const nr = r + dr * k, nc = c + dc * k;
                if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || g[nr][nc] !== p) break;
                cells.push([nr,nc]);
              }
              if (cells.length === 4) return cells;
            }
          }
        }
        return null;
      }
      function scoreWin(g) {
        let s = 0;
        const center = Math.floor(COLS / 2);
        for (let r = 0; r < ROWS; r++) if (g[r][center] === 2) s += 3; else if (g[r][center] === 1) s -= 3;
        const evalFour = (arr) => {
          const c2 = arr.filter((x) => x === 2).length;
          const c1 = arr.filter((x) => x === 1).length;
          const c0 = arr.filter((x) => x === 0).length;
          if (c2 === 4) return 10000;
          if (c1 === 4) return -10000;
          if (c2 === 3 && c0 === 1) return 12;
          if (c2 === 2 && c0 === 2) return 3;
          if (c1 === 3 && c0 === 1) return -18;
          return 0;
        };
        for (let r = 0; r < ROWS; r++) for (let c = 0; c <= COLS - 4; c++) s += evalFour([g[r][c],g[r][c+1],g[r][c+2],g[r][c+3]]);
        for (let c = 0; c < COLS; c++) for (let r = 0; r <= ROWS - 4; r++) s += evalFour([g[r][c],g[r+1][c],g[r+2][c],g[r+3][c]]);
        for (let r = 0; r <= ROWS - 4; r++) for (let c = 0; c <= COLS - 4; c++) s += evalFour([g[r][c],g[r+1][c+1],g[r+2][c+2],g[r+3][c+3]]);
        for (let r = 3; r < ROWS; r++) for (let c = 0; c <= COLS - 4; c++) s += evalFour([g[r][c],g[r-1][c+1],g[r-2][c+2],g[r-3][c+3]]);
        return s;
      }
      function minimax(g, depth, alpha, beta, maxing) {
        if (findWin(g, 2)) return [null, 100000 + depth];
        if (findWin(g, 1)) return [null, -100000 - depth];
        const valid = [3,2,4,1,5,0,6].filter((c) => dropRow(g, c) >= 0);
        if (!valid.length) return [null, 0];
        if (depth === 0) return [null, scoreWin(g)];
        let bestCol = valid[0];
        if (maxing) {
          let val = -Infinity;
          for (const c of valid) {
            const r = dropRow(g, c);
            g[r][c] = 2;
            const sc = minimax(g, depth - 1, alpha, beta, false)[1];
            g[r][c] = 0;
            if (sc > val) { val = sc; bestCol = c; }
            alpha = Math.max(alpha, val);
            if (alpha >= beta) break;
          }
          return [bestCol, val];
        } else {
          let val = Infinity;
          for (const c of valid) {
            const r = dropRow(g, c);
            g[r][c] = 1;
            const sc = minimax(g, depth - 1, alpha, beta, true)[1];
            g[r][c] = 0;
            if (sc < val) { val = sc; bestCol = c; }
            beta = Math.min(beta, val);
            if (alpha >= beta) break;
          }
          return [bestCol, val];
        }
      }
      function playCol(col) {
        if (over) return;
        const r = dropRow(grid, col);
        if (r < 0) return;
        grid[r][col] = turn;
        const won = findWin(grid, turn);
        if (won) {
          over = true;
          winSet = new Set(won.map(([rr, cc]) => rr + ',' + cc));
          score[String(turn)] = (score[String(turn)] || 0) + 1;
          localStorage.setItem('spark_c4_score', JSON.stringify(score));
          statusEl.textContent = (turn === 1 ? 'Red' : 'Yellow') + ' wins!';
          render();
          return;
        }
        const full = grid[0].every((x) => x !== 0);
        if (full) {
          over = true;
          statusEl.textContent = 'Draw!';
          render();
          return;
        }
        turn = turn === 1 ? 2 : 1;
        render();
        if (modeEl.value === 'ai' && turn === 2 && !over) {
          timer = setTimeout(() => {
            const [colPick] = minimax(grid, 4, -Infinity, Infinity, true);
            if (colPick !== null) playCol(colPick);
          }, 360);
        }
      }
      function render() {
        rack.innerHTML = '';
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'slot' + (grid[r][c] === 1 ? ' p1' : grid[r][c] === 2 ? ' p2' : '') + (winSet.has(r + ',' + c) ? ' win' : '');
            btn.onclick = () => {
              if (modeEl.value === 'ai' && turn === 2) return;
              playCol(c);
            };
            rack.appendChild(btn);
          }
        }
        if (!over) {
          statusEl.textContent = modeEl.value === 'ai'
            ? (turn === 1 ? "Your turn (Red)" : "AI thinking (Yellow)...")
            : (turn === 1 ? "Red's turn" : "Yellow's turn");
        }
        scoresEl.textContent = 'Red ' + (score['1'] || 0) + ' · Yellow ' + (score['2'] || 0);
      }
      document.getElementById('resetBtn').onclick = init;
      modeEl.onchange = init;
      init();
    })();
  </script>
</body>
</html>`;

export const GAME_2048_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>2048 Merge — SparkAI Games</title>
  <style>
    * { box-sizing: border-box; }
    body { margin:0; min-height:100vh; font-family:system-ui,-apple-system,sans-serif; background:#0f172a; color:#f8fafc; padding:16px; display:flex; justify-content:center; align-items:flex-start; }
    .card { width:100%; max-width:440px; background:#1e293b; border:1px solid #334155; border-radius:16px; padding:16px; }
    .head { display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:12px; }
    h1 { margin:0; font-size:22px; font-weight:800; }
    .stats { display:flex; gap:8px; }
    .stat { background:#0b1322; border:1px solid #334155; border-radius:10px; padding:6px 12px; text-align:center; min-width:74px; }
    .stat span { display:block; font-size:10px; color:#94a3b8; font-weight:700; }
    .stat strong { font-size:16px; font-variant-numeric:tabular-nums; }
    .actions { display:flex; gap:8px; margin-bottom:12px; }
    button { border:1px solid #334155; background:#0b1322; color:#f8fafc; border-radius:8px; padding:8px 12px; font-size:12px; font-weight:700; cursor:pointer; }
    button.primary { background:#2563eb; border-color:#2563eb; }
    .grid { background:#0b1322; border-radius:12px; padding:10px; display:grid; grid-template-columns:repeat(4,1fr); gap:10px; touch-action:none; user-select:none; }
    .tile { aspect-ratio:1/1; border-radius:9px; display:flex; align-items:center; justify-content:center; font-size:clamp(20px,5vw,30px); font-weight:800; font-variant-numeric:tabular-nums; background:#1e293b; color:#f8fafc; }
    .dpad { margin-top:12px; display:grid; grid-template-columns:repeat(3,48px); gap:6px; justify-content:center; }
    .dpad button { height:42px; padding:0; font-size:16px; }
    .note { margin-top:10px; text-align:center; font-size:12px; color:#94a3b8; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      <h1>2048</h1>
      <div class="stats">
        <div class="stat"><span>SCORE</span><strong id="score">0</strong></div>
        <div class="stat"><span>BEST</span><strong id="best">0</strong></div>
      </div>
    </div>
    <div class="actions">
      <button id="newBtn" class="primary" type="button">New Game</button>
      <button id="undoBtn" type="button">Undo</button>
      <span id="msg" style="font-size:12px;color:#6ee7b7;font-weight:700;align-self:center;margin-left:auto;"></span>
    </div>
    <div id="grid" class="grid"></div>
    <div class="dpad">
      <div></div><button type="button" data-dir="up">↑</button><div></div>
      <button type="button" data-dir="left">←</button><button type="button" data-dir="down">↓</button><button type="button" data-dir="right">→</button>
    </div>
    <div class="note">Use Arrow keys, WASD, swipe, or the buttons above.</div>
  </div>
  <script>
    (() => {
      const COLORS = {
        0:'#1e293b', 2:'#e2e8f0', 4:'#cbd5e1', 8:'#fdba74', 16:'#fb923c',
        32:'#f87171', 64:'#ef4444', 128:'#fde047', 256:'#facc15', 512:'#eab308',
        1024:'#34d399', 2048:'#10b981'
      };
      let board = [], score = 0, best = Number(localStorage.getItem('spark_2048_best') || 0), prev = null;
      const gridEl = document.getElementById('grid');
      const scoreEl = document.getElementById('score');
      const bestEl = document.getElementById('best');
      const msgEl = document.getElementById('msg');

      function spawn() {
        const empty = [];
        for (let i = 0; i < 16; i++) if (!board[i]) empty.push(i);
        if (!empty.length) return;
        board[empty[Math.floor(Math.random() * empty.length)]] = Math.random() < 0.9 ? 2 : 4;
      }
      function start() {
        board = Array(16).fill(0);
        score = 0; prev = null; msgEl.textContent = '';
        spawn(); spawn(); render();
      }
      function slideLine(arr) {
        const nz = arr.filter((x) => x > 0);
        const out = [];
        let gain = 0;
        for (let i = 0; i < nz.length; i++) {
          if (i + 1 < nz.length && nz[i] === nz[i + 1]) {
            const m = nz[i] * 2;
            out.push(m); gain += m; i++;
          } else {
            out.push(nz[i]);
          }
        }
        while (out.length < 4) out.push(0);
        return [out, gain];
      }
      function canMove() {
        for (let i = 0; i < 16; i++) if (!board[i]) return true;
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            const v = board[r * 4 + c];
            if (c < 3 && board[r * 4 + c + 1] === v) return true;
            if (r < 3 && board[(r + 1) * 4 + c] === v) return true;
          }
        }
        return false;
      }
      function move(dir) {
        const snap = board.slice();
        const snapScore = score;
        let next = Array(16).fill(0);
        let gain = 0;
        for (let i = 0; i < 4; i++) {
          let line = [];
          for (let j = 0; j < 4; j++) {
            const idx = dir === 'left' ? i * 4 + j
              : dir === 'right' ? i * 4 + (3 - j)
              : dir === 'up' ? j * 4 + i
              : (3 - j) * 4 + i;
            line.push(board[idx]);
          }
          const [slid, g] = slideLine(line);
          gain += g;
          for (let j = 0; j < 4; j++) {
            const idx = dir === 'left' ? i * 4 + j
              : dir === 'right' ? i * 4 + (3 - j)
              : dir === 'up' ? j * 4 + i
              : (3 - j) * 4 + i;
            next[idx] = slid[j];
          }
        }
        if (next.every((v, k) => v === board[k])) return;
        prev = { board: snap, score: snapScore };
        board = next; score += gain;
        if (score > best) { best = score; localStorage.setItem('spark_2048_best', String(best)); }
        spawn();
        if (board.includes(2048)) msgEl.textContent = 'You reached 2048!';
        else if (!canMove()) msgEl.textContent = 'Game Over';
        render();
      }
      function render() {
        scoreEl.textContent = String(score);
        bestEl.textContent = String(best);
        gridEl.innerHTML = '';
        for (const v of board) {
          const d = document.createElement('div');
          d.className = 'tile';
          d.style.background = COLORS[v] || '#059669';
          d.style.color = v > 0 && v <= 4 ? '#0f172a' : '#f8fafc';
          if (v >= 128 && v < 1024) d.style.color = '#0f172a';
          d.textContent = v ? String(v) : '';
          gridEl.appendChild(d);
        }
      }
      window.addEventListener('keydown', (e) => {
        const map = { ArrowLeft:'left', a:'left', A:'left', ArrowRight:'right', d:'right', D:'right', ArrowUp:'up', w:'up', W:'up', ArrowDown:'down', s:'down', S:'down' };
        if (map[e.key]) { e.preventDefault(); move(map[e.key]); }
      });
      let sx = 0, sy = 0;
      gridEl.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
      gridEl.addEventListener('pointerup', (e) => {
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
        move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      });
      document.querySelectorAll('[data-dir]').forEach((b) => b.onclick = () => move(b.dataset.dir));
      document.getElementById('newBtn').onclick = start;
      document.getElementById('undoBtn').onclick = () => { if (prev) { board = prev.board; score = prev.score; prev = null; msgEl.textContent = ''; render(); } };
      start();
    })();
  </script>
</body>
</html>`;

export const SNAKE_GAME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Snake Arcade — SparkAI Games</title>
  <style>
    * { box-sizing: border-box; }
    body { margin:0; min-height:100vh; font-family:system-ui,-apple-system,sans-serif; background:#0f172a; color:#f8fafc; padding:16px; display:flex; justify-content:center; align-items:flex-start; }
    .card { width:100%; max-width:460px; background:#1e293b; border:1px solid #334155; border-radius:16px; padding:16px; }
    .head { display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; }
    h1 { margin:0; font-size:18px; }
    .score { font-size:13px; font-weight:700; font-variant-numeric:tabular-nums; color:#cbd5e1; }
    .bar { display:flex; gap:8px; margin-bottom:12px; }
    select, button { border:1px solid #334155; background:#0b1322; color:#f8fafc; border-radius:8px; padding:7px 11px; font-size:12px; font-weight:600; cursor:pointer; }
    button.primary { background:#2563eb; border-color:#2563eb; }
    canvas { width:100%; aspect-ratio:1/1; background:#0b1322; border:2px solid #334155; border-radius:12px; display:block; touch-action:none; }
    .dpad { margin-top:12px; display:grid; grid-template-columns:repeat(3,50px); gap:6px; justify-content:center; }
    .dpad button { height:42px; font-size:16px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      <h1>Snake Arcade</h1>
      <div id="scoreLine" class="score">Score 0 · Best 0</div>
    </div>
    <div class="bar">
      <select id="speed">
        <option value="145">Chill</option>
        <option value="105" selected>Classic</option>
        <option value="72">Turbo</option>
      </select>
      <button id="pauseBtn" type="button">Pause</button>
      <button id="restartBtn" class="primary" type="button">Restart</button>
    </div>
    <canvas id="cv" width="400" height="400"></canvas>
    <div class="dpad">
      <div></div><button type="button" data-d="0,-1">↑</button><div></div>
      <button type="button" data-d="-1,0">←</button><button type="button" data-d="0,1">↓</button><button type="button" data-d="1,0">→</button>
    </div>
  </div>
  <script>
    (() => {
      const GRID = 20, CELL = 20;
      const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
      const scoreEl = document.getElementById('scoreLine');
      const speedEl = document.getElementById('speed');
      const pauseBtn = document.getElementById('pauseBtn');
      let snake = [], dir = [1,0], nextDir = [1,0], food = [12,10], score = 0, best = Number(localStorage.getItem('spark_snake_best') || 0), paused = false, over = false, loop = null;

      function placeFood() {
        while (true) {
          const fx = Math.floor(Math.random() * GRID), fy = Math.floor(Math.random() * GRID);
          if (!snake.some(([x, y]) => x === fx && y === fy)) { food = [fx, fy]; return; }
        }
      }
      function start() {
        snake = [[8,10],[7,10],[6,10]];
        dir = [1,0]; nextDir = [1,0]; score = 0; paused = false; over = false;
        pauseBtn.textContent = 'Pause';
        placeFood(); resetTimer(); draw();
      }
      function resetTimer() {
        if (loop) clearInterval(loop);
        loop = setInterval(tick, Number(speedEl.value));
      }
      function setDir(dx, dy) {
        if (dx === -dir[0] && dy === -dir[1]) return;
        nextDir = [dx, dy];
      }
      function tick() {
        if (paused || over) return;
        dir = nextDir;
        const head = [snake[0][0] + dir[0], snake[0][1] + dir[1]];
        if (head[0] < 0 || head[0] >= GRID || head[1] < 0 || head[1] >= GRID || snake.some(([x,y]) => x === head[0] && y === head[1])) {
          over = true; draw(); return;
        }
        snake.unshift(head);
        if (head[0] === food[0] && head[1] === food[1]) {
          score += 10;
          if (score > best) { best = score; localStorage.setItem('spark_snake_best', String(best)); }
          placeFood();
        } else {
          snake.pop();
        }
        draw();
      }
      function draw() {
        ctx.fillStyle = '#0b1322';
        ctx.fillRect(0, 0, 400, 400);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(food[0]*CELL + 10, food[1]*CELL + 10, 7, 0, Math.PI*2);
        ctx.fill();
        snake.forEach(([x,y], i) => {
          ctx.fillStyle = i === 0 ? '#34d399' : '#10b981';
          ctx.fillRect(x*CELL + 2, y*CELL + 2, CELL - 4, CELL - 4);
        });
        if (over || paused) {
          ctx.fillStyle = 'rgba(15,23,42,0.75)';
          ctx.fillRect(0, 0, 400, 400);
          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 22px system-ui';
          ctx.textAlign = 'center';
          ctx.fillText(over ? 'Game Over — Score ' + score : 'Paused', 200, 200);
        }
        scoreEl.textContent = 'Score ' + score + ' · Best ' + best;
      }
      window.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); setDir(0,-1); }
        else if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); setDir(0,1); }
        else if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); setDir(-1,0); }
        else if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); setDir(1,0); }
        else if (e.key === ' ') { e.preventDefault(); paused = !paused; pauseBtn.textContent = paused ? 'Resume' : 'Pause'; draw(); }
      });
      document.querySelectorAll('[data-d]').forEach((b) => {
        b.onclick = () => { const [dx,dy] = b.dataset.d.split(',').map(Number); setDir(dx,dy); };
      });
      pauseBtn.onclick = () => { if (!over) { paused = !paused; pauseBtn.textContent = paused ? 'Resume' : 'Pause'; draw(); } };
      document.getElementById('restartBtn').onclick = start;
      speedEl.onchange = resetTimer;
      start();
    })();
  </script>
</body>
</html>`;

export const TICTACTOE_GAME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tic-Tac-Toe — SparkAI Games</title>
  <style>
    * { box-sizing:border-box; }
    body { margin:0; min-height:100vh; font-family:system-ui,-apple-system,sans-serif; background:#0f172a; color:#f8fafc; padding:16px; display:flex; justify-content:center; align-items:flex-start; }
    .card { width:100%; max-width:400px; background:#1e293b; border:1px solid #334155; border-radius:16px; padding:16px; }
    .head { display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; }
    h1 { margin:0; font-size:18px; }
    .status { font-size:13px; font-weight:700; color:#e2e8f0; }
    .bar { display:flex; gap:8px; margin-bottom:14px; }
    select, button { border:1px solid #334155; background:#0b1322; color:#f8fafc; border-radius:8px; padding:8px 11px; font-size:12px; font-weight:600; cursor:pointer; }
    button.primary { background:#2563eb; border-color:#2563eb; }
    .board { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; }
    .cell { aspect-ratio:1/1; border-radius:12px; border:1px solid #334155; background:#0b1322; color:#f8fafc; font-size:44px; font-weight:800; cursor:pointer; }
    .cell.x { color:#60a5fa; }
    .cell.o { color:#f87171; }
    .cell.win { background:#172554; border-color:#60a5fa; }
    .scores { margin-top:14px; display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center; font-size:12px; color:#94a3b8; font-variant-numeric:tabular-nums; }
    .scores div { background:#0b1322; border:1px solid #334155; border-radius:10px; padding:8px; }
    .scores strong { display:block; font-size:16px; color:#f8fafc; margin-top:2px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head"><h1>Tic-Tac-Toe</h1><div id="status" class="status">Your turn (X)</div></div>
    <div class="bar">
      <select id="mode" style="flex:1;">
        <option value="unbeatable" selected>vs Unbeatable AI</option>
        <option value="casual">vs Casual AI</option>
        <option value="pvp">2 Players (Local)</option>
      </select>
      <button id="resetBtn" class="primary" type="button">New Round</button>
    </div>
    <div id="board" class="board"></div>
    <div class="scores">
      <div>Player X<strong id="sx">0</strong></div>
      <div>Draws<strong id="sd">0</strong></div>
      <div>Player O<strong id="so">0</strong></div>
    </div>
  </div>
  <script>
    (() => {
      const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
      let b = [], turn = 'X', over = false, winLine = [], timer = null;
      const sc = JSON.parse(localStorage.getItem('spark_ttt_score') || '{"X":0,"O":0,"D":0}');
      const boardEl = document.getElementById('board'), statusEl = document.getElementById('status'), modeEl = document.getElementById('mode');

      function checkWin(arr) {
        for (const l of LINES) if (arr[l[0]] && arr[l[0]] === arr[l[1]] && arr[l[0]] === arr[l[2]]) return { w: arr[l[0]], line: l };
        if (arr.every(Boolean)) return { w: 'D', line: [] };
        return null;
      }
      function mm(arr, maxing) {
        const res = checkWin(arr);
        if (res) return res.w === 'O' ? 10 : res.w === 'X' ? -10 : 0;
        let best = maxing ? -Infinity : Infinity;
        for (let i = 0; i < 9; i++) if (!arr[i]) {
          arr[i] = maxing ? 'O' : 'X';
          const v = mm(arr, !maxing);
          arr[i] = '';
          best = maxing ? Math.max(best, v) : Math.min(best, v);
        }
        return best;
      }
      function aiPick() {
        const open = b.map((v, i) => v ? -1 : i).filter((i) => i >= 0);
        if (modeEl.value === 'casual' && Math.random() < 0.45) return open[Math.floor(Math.random() * open.length)];
        let best = -Infinity, move = open[0];
        for (const i of open) {
          b[i] = 'O';
          const v = mm(b, false);
          b[i] = '';
          if (v > best) { best = v; move = i; }
        }
        return move;
      }
      function play(i) {
        if (over || b[i]) return;
        b[i] = turn;
        const res = checkWin(b);
        if (res) {
          over = true; winLine = res.line;
          sc[res.w] += 1;
          localStorage.setItem('spark_ttt_score', JSON.stringify(sc));
          statusEl.textContent = res.w === 'D' ? 'Draw!' : res.w + ' wins!';
          render();
          return;
        }
        turn = turn === 'X' ? 'O' : 'X';
        render();
        if (modeEl.value !== 'pvp' && turn === 'O' && !over) {
          timer = setTimeout(() => play(aiPick()), 260);
        }
      }
      function render() {
        boardEl.innerHTML = '';
        b.forEach((v, i) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'cell' + (v === 'X' ? ' x' : v === 'O' ? ' o' : '') + (winLine.includes(i) ? ' win' : '');
          btn.textContent = v;
          btn.onclick = () => { if (modeEl.value !== 'pvp' && turn === 'O') return; play(i); };
          boardEl.appendChild(btn);
        });
        if (!over) statusEl.textContent = modeEl.value === 'pvp' ? 'Turn: ' + turn : (turn === 'X' ? 'Your turn (X)' : 'AI thinking...');
        document.getElementById('sx').textContent = sc.X;
        document.getElementById('sd').textContent = sc.D;
        document.getElementById('so').textContent = sc.O;
      }
      function init() { if (timer) clearTimeout(timer); b = Array(9).fill(''); turn = 'X'; over = false; winLine = []; render(); }
      document.getElementById('resetBtn').onclick = init;
      modeEl.onchange = init;
      init();
    })();
  </script>
</body>
</html>`;

export const MEMORY_GAME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Memory Match — SparkAI Games</title>
  <style>
    * { box-sizing:border-box; }
    body { margin:0; min-height:100vh; font-family:system-ui,-apple-system,sans-serif; background:#0f172a; color:#f8fafc; padding:16px; display:flex; justify-content:center; align-items:flex-start; }
    .card { width:100%; max-width:460px; background:#1e293b; border:1px solid #334155; border-radius:16px; padding:16px; }
    .head { display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; }
    h1 { margin:0; font-size:18px; }
    .meta { font-size:12px; color:#cbd5e1; font-variant-numeric:tabular-nums; }
    .bar { display:flex; gap:8px; margin-bottom:12px; }
    select, button { border:1px solid #334155; background:#0b1322; color:#f8fafc; border-radius:8px; padding:7px 11px; font-size:12px; font-weight:600; cursor:pointer; }
    button.primary { background:#2563eb; border-color:#2563eb; }
    .grid { display:grid; gap:8px; }
    .tile { aspect-ratio:1/1; border-radius:10px; border:1px solid #334155; background:#0b1322; color:#f8fafc; font-size:28px; cursor:pointer; transition:transform 140ms ease, background 140ms ease; }
    .tile.open { background:#172554; border-color:#3b82f6; }
    .tile.matched { background:#064e3b; border-color:#10b981; cursor:default; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head"><h1>Memory Match</h1><div id="meta" class="meta">Moves 0 · 0s</div></div>
    <div class="bar">
      <select id="sizeSelect"><option value="8" selected>4 × 4 (8 Pairs)</option><option value="12">6 × 4 (12 Pairs)</option></select>
      <button id="resetBtn" class="primary" type="button">Shuffle &amp; Play</button>
    </div>
    <div id="grid" class="grid"></div>
  </div>
  <script>
    (() => {
      const SYMS = ['🚀','🌍','⚡','🎯','♟️','🎲','💎','🌙','🔥','🎵','🦁','🍀'];
      let deck = [], open = [], matched = new Set(), moves = 0, secs = 0, timer = null, lock = false;
      const gridEl = document.getElementById('grid'), metaEl = document.getElementById('meta'), sizeEl = document.getElementById('sizeSelect');

      function init() {
        if (timer) clearInterval(timer);
        const pairs = Number(sizeEl.value);
        const pool = SYMS.slice(0, pairs);
        deck = [...pool, ...pool].sort(() => Math.random() - 0.5);
        open = []; matched = new Set(); moves = 0; secs = 0; lock = false;
        timer = setInterval(() => {
          if (matched.size < deck.length) { secs += 1; updateMeta(); }
        }, 1000);
        gridEl.style.gridTemplateColumns = pairs === 12 ? 'repeat(6, 1fr)' : 'repeat(4, 1fr)';
        render();
      }
      function updateMeta() {
        const done = matched.size === deck.length;
        metaEl.textContent = (done ? 'Cleared in ' : 'Moves ') + moves + ' · ' + secs + 's';
      }
      function flip(idx) {
        if (lock || matched.has(idx) || open.includes(idx)) return;
        open.push(idx);
        render();
        if (open.length === 2) {
          moves += 1;
          const [a, b] = open;
          if (deck[a] === deck[b]) {
            matched.add(a); matched.add(b); open = []; render();
          } else {
            lock = true;
            setTimeout(() => { open = []; lock = false; render(); }, 650);
          }
        }
      }
      function render() {
        gridEl.innerHTML = '';
        deck.forEach((sym, i) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          const isOpen = open.includes(i), isMatched = matched.has(i);
          btn.className = 'tile' + (isMatched ? ' matched' : isOpen ? ' open' : '');
          btn.textContent = isOpen || isMatched ? sym : '?';
          btn.onclick = () => flip(i);
          gridEl.appendChild(btn);
        });
        updateMeta();
      }
      document.getElementById('resetBtn').onclick = init;
      sizeEl.onchange = init;
      init();
    })();
  </script>
</body>
</html>`;
