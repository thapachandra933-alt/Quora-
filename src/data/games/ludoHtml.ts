export const LUDO_GAME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Ludo Royal — SparkAI Games</title>
  <style>
    :root {
      --bg: #0f172a;
      --panel: #1e293b;
      --panel-2: #0b1322;
      --border: #334155;
      --text: #f8fafc;
      --muted: #94a3b8;
      --red: #dc2626;
      --green: #16a34a;
      --yellow: #eab308;
      --blue: #2563eb;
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
      grid-template-columns: minmax(0, 1fr) 295px;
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
      margin-bottom: 10px;
    }
    .title { margin: 0; font-size: 16px; font-weight: 700; }
    .turn-banner {
      font-size: 12px;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 8px;
      background: var(--panel-2);
      border: 1px solid var(--border);
    }
    .board-box {
      position: relative;
      width: 100%;
      max-width: 540px;
      margin: 0 auto;
      aspect-ratio: 1 / 1;
      background: #ffffff;
      border: 3px solid #334155;
      border-radius: 10px;
      overflow: hidden;
      user-select: none;
    }
    .ludo-grid {
      display: grid;
      grid-template-columns: repeat(15, 1fr);
      grid-template-rows: repeat(15, 1fr);
      width: 100%;
      height: 100%;
    }
    .cell {
      border: 0.5px solid #cbd5e1;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: clamp(9px, 1.5vw, 13px);
      font-weight: 700;
      color: #475569;
    }
    .cell.c-red { background: #dc2626; border-color: #b91c1c; color: #fff; }
    .cell.c-green { background: #16a34a; border-color: #15803d; color: #fff; }
    .cell.c-yellow { background: #eab308; border-color: #ca8a04; color: #1e293b; }
    .cell.c-blue { background: #2563eb; border-color: #1d4ed8; color: #fff; }
    .cell.yard-inner { background: #ffffff; border-color: #e2e8f0; }
    .cell.safe { background: #f1f5f9; }
    .cell.center {
      background: linear-gradient(135deg, #dc2626 25%, #16a34a 25%, #16a34a 50%, #eab308 50%, #eab308 75%, #2563eb 75%);
      border: 0;
    }
    .tokens-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .token {
      position: absolute;
      width: 5.2%;
      height: 5.2%;
      border-radius: 50%;
      border: 2.5px solid #ffffff;
      box-shadow: 0 2px 5px rgba(15, 23, 42, 0.55);
      transform: translate(-50%, -50%);
      transition: left 180ms ease, top 180ms ease, transform 150ms ease;
      pointer-events: auto;
      cursor: default;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 9px;
      font-weight: 800;
      color: #ffffff;
      padding: 0;
    }
    .token.red { background: #ef4444; }
    .token.green { background: #22c55e; }
    .token.yellow { background: #facc15; color: #0f172a; border-color: #0f172a; }
    .token.blue { background: #3b82f6; }
    .token.movable {
      cursor: pointer;
      animation: pop 0.8s ease-in-out infinite alternate;
      box-shadow: 0 0 0 3px #ffffff, 0 0 0 5px #0f172a;
      z-index: 10;
    }
    @keyframes pop {
      from { transform: translate(-50%, -50%) scale(1); }
      to { transform: translate(-50%, -50%) scale(1.22); }
    }
    .side-card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .dice-panel {
      background: var(--panel-2);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .dice-btn {
      width: 64px;
      height: 64px;
      border-radius: 14px;
      border: 2px solid #94a3b8;
      background: #ffffff;
      color: #0f172a;
      font-size: 32px;
      font-weight: 800;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: transform 120ms ease;
    }
    .dice-btn:hover:not(:disabled) { transform: scale(1.05); border-color: #3b82f6; }
    .dice-btn:disabled { opacity: 0.6; cursor: not-allowed; }
    .dice-btn.rolling { transform: rotate(15deg) scale(1.08); }
    .dice-info { flex: 1; min-width: 0; }
    .dice-hint { font-size: 13px; font-weight: 700; margin-bottom: 4px; }
    .dice-sub { font-size: 12px; color: var(--muted); line-height: 1.35; }
    .players-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .player-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--panel-2);
      font-size: 12px;
    }
    .player-row.active { border-color: #f8fafc; background: #172554; }
    .player-name { display: flex; align-items: center; gap: 7px; font-weight: 700; }
    .swatch { width: 11px; height: 11px; border-radius: 50%; display: inline-block; }
    .seat-select {
      border: 1px solid var(--border);
      background: var(--panel);
      color: var(--text);
      border-radius: 6px;
      padding: 3px 6px;
      font-size: 11px;
      font-weight: 600;
    }
    .btn-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    button.btn {
      border: 1px solid var(--border);
      background: var(--panel-2);
      color: var(--text);
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    button.btn.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
    .log-box {
      border: 1px solid var(--border);
      background: var(--panel-2);
      border-radius: 9px;
      padding: 8px 10px;
      font-size: 11px;
      color: var(--muted);
      max-height: 120px;
      overflow-y: auto;
      line-height: 1.45;
    }
  </style>
</head>
<body>
  <div class="app">
    <section class="board-card">
      <div class="top-bar">
        <h1 class="title">Ludo Royal</h1>
        <div id="turnBanner" class="turn-banner">Red's Turn</div>
      </div>
      <div class="board-box">
        <div id="ludoGrid" class="ludo-grid"></div>
        <div id="tokensLayer" class="tokens-layer"></div>
      </div>
    </section>

    <aside class="side-card">
      <div class="dice-panel">
        <button id="diceBtn" class="dice-btn" type="button" aria-label="Roll dice">🎲</button>
        <div class="dice-info">
          <div id="diceHint" class="dice-hint">Click dice to roll</div>
          <div id="diceSub" class="dice-sub">Roll a 6 to bring a token out of home yard.</div>
        </div>
      </div>

      <div class="players-list" id="playersList"></div>

      <div class="btn-row">
        <button id="newGameBtn" class="btn primary" type="button">New Match</button>
        <button id="soundBtn" class="btn" type="button">Sound: On</button>
      </div>

      <div id="logBox" class="log-box">Welcome to Ludo! Roll the dice to begin.</div>
    </aside>
  </div>

  <script>
    (() => {
      // 52 outer track coordinates (row, col) on 15x15 grid
      const TRACK = [
        [6,1],[6,2],[6,3],[6,4],[6,5],
        [5,6],[4,6],[3,6],[2,6],[1,6],[0,6],
        [0,7],[0,8],
        [1,8],[2,8],[3,8],[4,8],[5,8],
        [6,9],[6,10],[6,11],[6,12],[6,13],[6,14],
        [7,14],[8,14],
        [8,13],[8,12],[8,11],[8,10],[8,9],
        [9,8],[10,8],[11,8],[12,8],[13,8],[14,8],
        [14,7],[14,6],
        [13,6],[12,6],[11,6],[10,6],[9,6],
        [8,5],[8,4],[8,3],[8,2],[8,1],[8,0],
        [7,0],[6,0]
      ];
      const SAFE_GLOBAL = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
      const HOME_PATHS = {
        red:    [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],
        green:  [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
        yellow: [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]],
        blue:   [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]]
      };
      const YARD_SPOTS = {
        red:    [[2,2],[2,3.5],[3.5,2],[3.5,3.5]],
        green:  [[2,10.5],[2,12],[3.5,10.5],[3.5,12]],
        yellow: [[10.5,10.5],[10.5,12],[12,10.5],[12,12]],
        blue:   [[10.5,2],[10.5,3.5],[12,2],[12,3.5]]
      };
      const PLAYERS = [
        { key: 'red',    label: 'Red',    hex: '#dc2626', start: 0 },
        { key: 'green',  label: 'Green',  hex: '#16a34a', start: 13 },
        { key: 'yellow', label: 'Yellow', hex: '#eab308', start: 26 },
        { key: 'blue',   label: 'Blue',   hex: '#2563eb', start: 39 }
      ];
      const DICE_FACES = ['🎲','⚀','⚁','⚂','⚃','⚄','⚅'];

      let seatConfig = { red: 'human', green: 'ai', yellow: 'ai', blue: 'ai' };
      let soundOn = true;
      let audioCtx = null;
      function tone(f, d) {
        if (!soundOn) return;
        try {
          audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
          const o = audioCtx.createOscillator();
          const g = audioCtx.createGain();
          o.frequency.value = f;
          g.gain.setValueAtTime(0.08, audioCtx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + d);
          o.connect(g); g.connect(audioCtx.destination);
          o.start(); o.stop(audioCtx.currentTime + d);
        } catch {}
      }

      const gridEl = document.getElementById('ludoGrid');
      const tokensLayer = document.getElementById('tokensLayer');
      const turnBanner = document.getElementById('turnBanner');
      const diceBtn = document.getElementById('diceBtn');
      const diceHint = document.getElementById('diceHint');
      const diceSub = document.getElementById('diceSub');
      const playersList = document.getElementById('playersList');
      const logBox = document.getElementById('logBox');

      let state = null;
      let timer = null;

      function buildBoardCells() {
        gridEl.innerHTML = '';
        for (let r = 0; r < 15; r++) {
          for (let c = 0; c < 15; c++) {
            const cell = document.createElement('div');
            cell.className = 'cell';
            // 4 corner yards
            if (r < 6 && c < 6) {
              cell.classList.add(r >= 1 && r <= 4 && c >= 1 && c <= 4 ? 'yard-inner' : 'c-red');
            } else if (r < 6 && c > 8) {
              cell.classList.add(r >= 1 && r <= 4 && c >= 10 && c <= 13 ? 'yard-inner' : 'c-green');
            } else if (r > 8 && c > 8) {
              cell.classList.add(r >= 10 && r <= 13 && c >= 10 && c <= 13 ? 'yard-inner' : 'c-yellow');
            } else if (r > 8 && c < 6) {
              cell.classList.add(r >= 10 && r <= 13 && c >= 1 && c <= 4 ? 'yard-inner' : 'c-blue');
            } else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) {
              cell.classList.add('center');
              if (r === 7 && c === 7) cell.textContent = '★';
            } else if (r === 7 && c >= 1 && c <= 5) {
              cell.classList.add('c-red');
            } else if (c === 7 && r >= 1 && r <= 5) {
              cell.classList.add('c-green');
            } else if (r === 7 && c >= 9 && c <= 13) {
              cell.classList.add('c-yellow');
            } else if (c === 7 && r >= 9 && r <= 13) {
              cell.classList.add('c-blue');
            } else if (r === 6 && c === 1) {
              cell.classList.add('c-red'); cell.textContent = '★';
            } else if (r === 1 && c === 8) {
              cell.classList.add('c-green'); cell.textContent = '★';
            } else if (r === 8 && c === 13) {
              cell.classList.add('c-yellow'); cell.textContent = '★';
            } else if (r === 13 && c === 6) {
              cell.classList.add('c-blue'); cell.textContent = '★';
            } else {
              const tIdx = TRACK.findIndex(([tr, tc]) => tr === r && tc === c);
              if (tIdx >= 0 && SAFE_GLOBAL.has(tIdx)) {
                cell.classList.add('safe');
                cell.textContent = '★';
              }
            }
            gridEl.appendChild(cell);
          }
        }
      }

      function addLog(msg) {
        const line = document.createElement('div');
        line.textContent = msg;
        logBox.prepend(line);
        while (logBox.children.length > 25) logBox.removeChild(logBox.lastChild);
      }

      function activePlayerIndices() {
        return PLAYERS.map((p, i) => (seatConfig[p.key] !== 'off' ? i : -1)).filter((i) => i >= 0);
      }

      function startNewMatch() {
        if (timer) { clearTimeout(timer); timer = null; }
        const active = activePlayerIndices();
        if (active.length < 2) {
          seatConfig.red = 'human';
          seatConfig.yellow = 'ai';
        }
        const firstIdx = activePlayerIndices()[0];
        state = {
          tokens: {
            red: [-1, -1, -1, -1],
            green: [-1, -1, -1, -1],
            yellow: [-1, -1, -1, -1],
            blue: [-1, -1, -1, -1]
          },
          turnIdx: firstIdx,
          dice: null,
          phase: 'ROLL', // ROLL | MOVE | OVER
          sixesInRow: 0,
          winner: null
        };
        logBox.innerHTML = 'New Ludo match started!';
        render();
        maybeTriggerAi();
      }

      function globalTrackIndex(playerKey, relPos) {
        if (relPos < 0 || relPos > 50) return -1;
        const p = PLAYERS.find((x) => x.key === playerKey);
        return (p.start + relPos) % 52;
      }

      function getLegalMoves(playerKey, roll) {
        const arr = state.tokens[playerKey];
        const legal = [];
        for (let i = 0; i < 4; i++) {
          const pos = arr[i];
          if (pos === 56) continue;
          if (pos === -1) {
            if (roll === 6) legal.push(i);
          } else if (pos + roll <= 56) {
            legal.push(i);
          }
        }
        return legal;
      }

      function nextTurn(bonus) {
        if (state.winner) return;
        if (!bonus) {
          const active = activePlayerIndices();
          const curPos = active.indexOf(state.turnIdx);
          state.turnIdx = active[(curPos + 1) % active.length];
          state.sixesInRow = 0;
        }
        state.dice = null;
        state.phase = 'ROLL';
        render();
        maybeTriggerAi();
      }

      function doRoll() {
        if (!state || state.phase !== 'ROLL' || state.winner) return;
        const player = PLAYERS[state.turnIdx];
        diceBtn.classList.add('rolling');
        tone(340, 0.06);
        setTimeout(() => {
          diceBtn.classList.remove('rolling');
          const roll = Math.floor(Math.random() * 6) + 1;
          state.dice = roll;
          tone(480 + roll * 35, 0.09);

          if (roll === 6) {
            state.sixesInRow += 1;
            if (state.sixesInRow >= 3) {
              addLog(player.label + ' rolled three 6s — turn skipped.');
              render();
              timer = setTimeout(() => nextTurn(false), 750);
              return;
            }
          } else {
            state.sixesInRow = 0;
          }

          const legal = getLegalMoves(player.key, roll);
          if (legal.length === 0) {
            addLog(player.label + ' rolled ' + roll + ' (no legal moves).');
            state.phase = 'WAIT';
            render();
            timer = setTimeout(() => nextTurn(false), 650);
            return;
          }

          state.phase = 'MOVE';
          addLog(player.label + ' rolled ' + roll + '.');
          render();

          if (seatConfig[player.key] === 'ai') {
            timer = setTimeout(() => {
              const choice = pickAiToken(player.key, roll, legal);
              moveToken(choice);
            }, 480);
          } else if (legal.length === 1 && state.tokens[player.key][legal[0]] === -1) {
            // Let human click or tap smoothly, or keep interactive highlight!
          }
        }, 180);
      }

      function pickAiToken(playerKey, roll, legal) {
        let best = legal[0];
        let bestScore = -999;
        for (const tIdx of legal) {
          const cur = state.tokens[playerKey][tIdx];
          const nxt = cur === -1 ? 0 : cur + roll;
          let sc = nxt;
          if (cur === -1) sc += 35; // prioritize entering board
          if (nxt === 56) sc += 120; // finish home
          const gIdx = globalTrackIndex(playerKey, nxt);
          if (gIdx >= 0) {
            if (SAFE_GLOBAL.has(gIdx)) sc += 25;
            for (const other of PLAYERS) {
              if (other.key === playerKey || seatConfig[other.key] === 'off') continue;
              const hits = state.tokens[other.key].some((op) => globalTrackIndex(other.key, op) === gIdx);
              if (hits && !SAFE_GLOBAL.has(gIdx)) sc += 95;
            }
          }
          if (sc > bestScore) { bestScore = sc; best = tIdx; }
        }
        return best;
      }

      function moveToken(tIdx) {
        if (!state || state.phase !== 'MOVE' || state.winner) return;
        const player = PLAYERS[state.turnIdx];
        const roll = state.dice;
        const legal = getLegalMoves(player.key, roll);
        if (!legal.includes(tIdx)) return;

        const oldPos = state.tokens[player.key][tIdx];
        const newPos = oldPos === -1 ? 0 : oldPos + roll;
        state.tokens[player.key][tIdx] = newPos;
        tone(580, 0.08);

        let bonus = roll === 6;
        const gIdx = globalTrackIndex(player.key, newPos);
        if (gIdx >= 0 && !SAFE_GLOBAL.has(gIdx)) {
          for (const other of PLAYERS) {
            if (other.key === player.key || seatConfig[other.key] === 'off') continue;
            state.tokens[other.key].forEach((opPos, oIdx) => {
              if (globalTrackIndex(other.key, opPos) === gIdx) {
                state.tokens[other.key][oIdx] = -1;
                bonus = true;
                tone(260, 0.16);
                addLog(player.label + ' captured ' + other.label + '!');
              }
            });
          }
        }

        if (newPos === 56) {
          bonus = true;
          tone(760, 0.14);
          addLog(player.label + ' brought a token home!');
        }

        if (state.tokens[player.key].every((p) => p === 56)) {
          state.winner = player.label;
          state.phase = 'OVER';
          tone(880, 0.3);
          addLog('🏆 ' + player.label + ' wins the Ludo match!');
          render();
          return;
        }

        nextTurn(bonus);
      }

      function maybeTriggerAi() {
        if (!state || state.winner || state.phase !== 'ROLL') return;
        const player = PLAYERS[state.turnIdx];
        if (seatConfig[player.key] === 'ai') {
          timer = setTimeout(doRoll, 450);
        }
      }

      function tokenCoord(playerKey, tIdx, pos) {
        if (pos === -1) {
          const [r, c] = YARD_SPOTS[playerKey][tIdx];
          return [r + 0.5, c + 0.5];
        }
        if (pos <= 50) {
          const [r, c] = TRACK[globalTrackIndex(playerKey, pos)];
          return [r + 0.5, c + 0.5];
        }
        const [r, c] = HOME_PATHS[playerKey][Math.min(5, pos - 51)];
        return [r + 0.5, c + 0.5];
      }

      function render() {
        const curPlayer = PLAYERS[state.turnIdx];
        const isHuman = seatConfig[curPlayer.key] === 'human';
        turnBanner.textContent = state.winner
          ? 'Winner: ' + state.winner
          : curPlayer.label + (isHuman ? ' (You)' : ' (Bot)');
        turnBanner.style.borderColor = curPlayer.hex;

        diceBtn.textContent = DICE_FACES[state.dice || 0];
        diceBtn.disabled = state.phase !== 'ROLL' || !isHuman || Boolean(state.winner);

        if (state.winner) {
          diceHint.textContent = state.winner + ' wins!';
          diceSub.textContent = 'Press New Match to play again.';
        } else if (state.phase === 'ROLL') {
          diceHint.textContent = isHuman ? 'Your turn — Roll Dice' : curPlayer.label + ' Bot rolling...';
          diceSub.textContent = 'Roll 6 to exit yard or capture opponents for a bonus roll.';
        } else if (state.phase === 'MOVE') {
          diceHint.textContent = 'Rolled ' + state.dice + (isHuman ? ' — Tap a glowing token' : ' — Bot moving');
          diceSub.textContent = state.dice === 6 ? 'Bonus roll granted for rolling 6!' : 'Move a highlighted token.';
        } else {
          diceHint.textContent = 'No legal moves';
          diceSub.textContent = 'Passing turn...';
        }

        // Render tokens with slight offset when sharing a cell
        tokensLayer.innerHTML = '';
        const legal = state.phase === 'MOVE' ? getLegalMoves(curPlayer.key, state.dice) : [];
        const groups = new Map();

        PLAYERS.forEach((p) => {
          if (seatConfig[p.key] === 'off') return;
          state.tokens[p.key].forEach((pos, idx) => {
            const [r, c] = tokenCoord(p.key, idx, pos);
            const k = r.toFixed(1) + ',' + c.toFixed(1);
            if (!groups.has(k)) groups.set(k, []);
            groups.get(k).push({ p, idx, pos, r, c });
          });
        });

        groups.forEach((items) => {
          items.forEach((item, gIdx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'token ' + item.p.key;
            const canMove =
              item.p.key === curPlayer.key &&
              state.phase === 'MOVE' &&
              isHuman &&
              legal.includes(item.idx);
            if (canMove) {
              btn.classList.add('movable');
              btn.onclick = () => moveToken(item.idx);
            }
            const angle = items.length > 1 ? (gIdx * Math.PI * 2) / items.length : 0;
            const spread = items.length > 1 ? 0.16 : 0;
            const leftPct = ((item.c + Math.cos(angle) * spread) / 15) * 100;
            const topPct = ((item.r + Math.sin(angle) * spread) / 15) * 100;
            btn.style.left = leftPct + '%';
            btn.style.top = topPct + '%';
            btn.textContent = String(item.idx + 1);
            btn.ariaLabel = item.p.label + ' token ' + (item.idx + 1);
            tokensLayer.appendChild(btn);
          });
        });

        // Players panel
        playersList.innerHTML = '';
        PLAYERS.forEach((p, idx) => {
          const row = document.createElement('div');
          row.className = 'player-row' + (idx === state.turnIdx && !state.winner ? ' active' : '');
          const homeCount = state.tokens[p.key].filter((x) => x === 56).length;
          const left = document.createElement('div');
          left.className = 'player-name';
          left.innerHTML = '<span class="swatch" style="background:' + p.hex + '"></span><span>' +
            p.label + ' (' + homeCount + '/4)</span>';
          const sel = document.createElement('select');
          sel.className = 'seat-select';
          sel.innerHTML = '<option value="human">Human</option><option value="ai">AI Bot</option><option value="off">Off</option>';
          sel.value = seatConfig[p.key];
          sel.onchange = () => {
            seatConfig[p.key] = sel.value;
            startNewMatch();
          };
          row.appendChild(left);
          row.appendChild(sel);
          playersList.appendChild(row);
        });
      }

      diceBtn.onclick = doRoll;
      document.getElementById('newGameBtn').onclick = startNewMatch;
      document.getElementById('soundBtn').onclick = (e) => {
        soundOn = !soundOn;
        e.currentTarget.textContent = soundOn ? 'Sound: On' : 'Sound: Off';
      };

      buildBoardCells();
      startNewMatch();
    })();
  </script>
</body>
</html>`;
