import type { BuiltApp } from '../types';

export const AI_EXAMPLE_APPS: BuiltApp[] = [
  {
    id: 'example-focus-timer',
    title: 'Focus Timer & Checklist',
    description:
      'Interactive Pomodoro timer with 25/5/15 modes, live progress ring, and session task checklist.',
    prompt:
      'Create a clean Pomodoro focus timer app with 25/5/15 minute presets, start/pause/reset controls, a session task checklist, and session counter.',
    createdAt: 1733900000000,
    updatedAt: 1733900000000,
    buildSteps: [
      'Design timer layout and responsive card grid',
      'Implement 25m, 5m, and 15m countdown ring',
      'Add persistent focus checklist and session tally',
      'Verify keyboard and mobile responsiveness',
    ],
    buildNotes:
      'Built a distraction-free Pomodoro workspace with preset intervals, an animated SVG countdown ring, and a persistent task list.',
    code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Focus Timer & Checklist</title>
  <style>
    :root { --bg:#f8fafc; --card:#ffffff; --text:#0f172a; --muted:#64748b; --line:#e2e8f0; --accent:#2563eb; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--text); min-height:100vh; padding:24px; }
    .wrap { max-width:840px; margin:0 auto; display:grid; grid-template-columns:1fr 1fr; gap:20px; }
    @media (max-width:720px){ .wrap{ grid-template-columns:1fr; } }
    .card { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:22px; }
    h1 { margin:0 0 4px; font-size:20px; }
    .sub { color:var(--muted); font-size:13px; margin:0 0 18px; }
    .tabs { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; background:#f1f5f9; padding:4px; border-radius:10px; margin-bottom:20px; }
    .tab { border:0; background:transparent; padding:8px; border-radius:8px; font-size:12px; font-weight:600; color:var(--muted); cursor:pointer; }
    .tab.active { background:#fff; color:var(--text); box-shadow:0 1px 2px rgba(15,23,42,.08); }
    .ring-wrap { position:relative; width:190px; height:190px; margin:0 auto 18px; display:flex; align-items:center; justify-content:center; }
    .ring-wrap svg { transform:rotate(-90deg); width:190px; height:190px; }
    .time { position:absolute; font-size:38px; font-weight:700; font-variant-numeric:tabular-nums; letter-spacing:-0.02em; }
    .controls { display:flex; justify-content:center; gap:10px; }
    .btn { border:1px solid var(--line); background:#fff; color:var(--text); padding:10px 18px; border-radius:10px; font-size:13px; font-weight:600; cursor:pointer; }
    .btn.primary { background:var(--accent); border-color:var(--accent); color:#fff; }
    .stats { margin-top:18px; padding-top:14px; border-top:1px solid var(--line); display:flex; justify-content:space-between; font-size:13px; color:var(--muted); }
    .form { display:flex; gap:8px; margin-bottom:14px; }
    .input { flex:1; border:1px solid var(--line); border-radius:10px; padding:9px 12px; font-size:13px; }
    ul { list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:8px; max-height:280px; overflow:auto; }
    li { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:9px 11px; border:1px solid var(--line); border-radius:10px; font-size:13px; }
    li.done span { text-decoration:line-through; color:var(--muted); }
    .del { border:0; background:transparent; color:var(--muted); cursor:pointer; font-size:14px; padding:2px 6px; }
  </style>
</head>
<body>
  <div class="wrap">
    <section class="card">
      <h1>Focus Timer</h1>
      <p class="sub">Stay on track with structured deep-work intervals.</p>
      <div class="tabs">
        <button class="tab active" data-min="25">Focus 25m</button>
        <button class="tab" data-min="5">Short 5m</button>
        <button class="tab" data-min="15">Long 15m</button>
      </div>
      <div class="ring-wrap">
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="52" fill="none" stroke="#e2e8f0" stroke-width="8" />
          <circle id="arc" cx="60" cy="60" r="52" fill="none" stroke="#2563eb" stroke-width="8" stroke-linecap="round" stroke-dasharray="326.73" stroke-dashoffset="0" />
        </svg>
        <div id="clock" class="time">25:00</div>
      </div>
      <div class="controls">
        <button id="toggleBtn" class="btn primary">Start</button>
        <button id="resetBtn" class="btn">Reset</button>
      </div>
      <div class="stats">
        <span>Completed sessions</span>
        <strong id="sessionCount">0</strong>
      </div>
    </section>

    <section class="card">
      <h1>Session Tasks</h1>
      <p class="sub">Check off goals during your focus block.</p>
      <form id="taskForm" class="form">
        <input id="taskInput" class="input" placeholder="Add a focus task..." />
        <button class="btn primary" type="submit">Add</button>
      </form>
      <ul id="taskList"></ul>
    </section>
  </div>
  <script>
    const CIRC = 326.73;
    let totalSec = 25 * 60, remainSec = 25 * 60, timerId = null, sessions = 0;
    let tasks = [{ text: 'Review key project milestones', done: false }, { text: 'Draft summary notes', done: false }];
    try {
      const saved = JSON.parse(localStorage.getItem('spark_demo_pomodoro') || 'null');
      if (saved && Array.isArray(saved.tasks)) { tasks = saved.tasks; sessions = saved.sessions || 0; }
    } catch {}
    const clock = document.getElementById('clock');
    const arc = document.getElementById('arc');
    const toggleBtn = document.getElementById('toggleBtn');
    const sessionEl = document.getElementById('sessionCount');
    function save(){ try{ localStorage.setItem('spark_demo_pomodoro', JSON.stringify({ tasks, sessions })); }catch{} }
    function renderClock(){
      const m = String(Math.floor(remainSec / 60)).padStart(2,'0');
      const s = String(remainSec % 60).padStart(2,'0');
      clock.textContent = m + ':' + s;
      arc.style.strokeDashoffset = String(CIRC * (1 - remainSec / totalSec));
      sessionEl.textContent = String(sessions);
    }
    function stop(){ clearInterval(timerId); timerId = null; toggleBtn.textContent = 'Start'; }
    toggleBtn.onclick = () => {
      if (timerId) { stop(); return; }
      toggleBtn.textContent = 'Pause';
      timerId = setInterval(() => {
        if (remainSec > 0) { remainSec--; renderClock(); }
        else { stop(); sessions++; save(); remainSec = totalSec; renderClock(); }
      }, 1000);
    };
    document.getElementById('resetBtn').onclick = () => { stop(); remainSec = totalSec; renderClock(); };
    document.querySelectorAll('.tab').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        stop(); totalSec = Number(btn.dataset.min) * 60; remainSec = totalSec; renderClock();
      };
    });
    const listEl = document.getElementById('taskList');
    function renderTasks(){
      listEl.innerHTML = '';
      tasks.forEach((t, i) => {
        const li = document.createElement('li');
        if (t.done) li.className = 'done';
        const left = document.createElement('label');
        left.style.cssText = 'display:flex;align-items:center;gap:8px;cursor:pointer;flex:1;';
        const cb = document.createElement('input');
        cb.type = 'checkbox'; cb.checked = !!t.done;
        cb.onchange = () => { tasks[i].done = cb.checked; save(); renderTasks(); };
        const span = document.createElement('span');
        span.textContent = t.text;
        left.append(cb, span);
        const del = document.createElement('button');
        del.className = 'del'; del.textContent = '×';
        del.onclick = () => { tasks.splice(i,1); save(); renderTasks(); };
        li.append(left, del);
        listEl.appendChild(li);
      });
    }
    document.getElementById('taskForm').onsubmit = (e) => {
      e.preventDefault();
      const inp = document.getElementById('taskInput');
      const v = inp.value.trim();
      if (!v) return;
      tasks.unshift({ text: v, done: false });
      inp.value = ''; save(); renderTasks();
    };
    renderClock(); renderTasks();
  </script>
</body>
</html>`,
  },
  {
    id: 'example-expense-ledger',
    title: 'Personal Expense Ledger',
    description:
      'Track daily spending with category filters, breakdown bars, and instant totals.',
    prompt:
      'Build a personal expense tracker app with amount, category, date inputs, total spend summary, category breakdown bars, and delete support.',
    createdAt: 1733890000000,
    updatedAt: 1733890000000,
    buildSteps: [
      'Build expense input bar and summary metrics',
      'Add live category totals and percentage bars',
      'Wire category filter and local persistence',
    ],
    buildNotes:
      'Created an interactive budget tracker with instant category bars, filtering, and safe local storage persistence.',
    code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Personal Expense Ledger</title>
  <style>
    *{box-sizing:border-box;}
    body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;}
    .container{max-width:880px;margin:0 auto;display:grid;gap:18px;}
    .card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:20px;}
    .header{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;}
    h1{margin:0;font-size:20px;}
    .total{font-size:28px;font-weight:700;font-variant-numeric:tabular-nums;}
    .grid{display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:10px;}
    @media(max-width:680px){.grid{grid-template-columns:1fr;}}
    input,select{border:1px solid #cbd5e1;border-radius:10px;padding:9px 11px;font-size:13px;background:#fff;}
    button.add{background:#0f172a;color:#fff;border:0;border-radius:10px;padding:9px 16px;font-size:13px;font-weight:600;cursor:pointer;}
    .bars{display:grid;gap:10px;margin-top:8px;}
    .bar-row{display:grid;gap:4px;font-size:12px;}
    .bar-head{display:flex;justify-content:space-between;font-variant-numeric:tabular-nums;}
    .track{height:8px;background:#f1f5f9;border-radius:99px;overflow:hidden;}
    .fill{height:100%;background:#2563eb;border-radius:99px;}
    table{width:100%;border-collapse:collapse;font-size:13px;}
    th,td{padding:10px 8px;border-bottom:1px solid #f1f5f9;text-align:left;}
    th{font-size:11px;color:#64748b;font-weight:600;}
    .num{text-align:right;font-variant-numeric:tabular-nums;font-weight:600;}
    .del{border:0;background:transparent;color:#94a3b8;cursor:pointer;font-size:14px;}
    .del:hover{color:#dc2626;}
  </style>
</head>
<body>
  <div class="container">
    <div class="card header">
      <div>
        <h1>Personal Expense Ledger</h1>
        <p style="margin:4px 0 0;color:#64748b;font-size:13px;">Log daily purchases and monitor category share.</p>
      </div>
      <div style="text-align:right;">
        <div style="font-size:11px;color:#64748b;">Total Spend</div>
        <div id="totalSpend" class="total">$0.00</div>
      </div>
    </div>

    <form id="expForm" class="card grid">
      <input id="title" placeholder="Description (e.g., Groceries)" required />
      <input id="amount" type="number" step="0.01" min="0.01" placeholder="Amount ($)" required />
      <select id="category">
        <option>Food</option>
        <option>Transport</option>
        <option>Utilities</option>
        <option>Shopping</option>
        <option>Other</option>
      </select>
      <button class="add" type="submit">Add Entry</button>
    </form>

    <div class="card">
      <div style="font-size:13px;font-weight:600;margin-bottom:8px;">Category Breakdown</div>
      <div id="bars" class="bars"></div>
    </div>

    <div class="card" style="overflow-x:auto;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong style="font-size:13px;">Entries</strong>
        <select id="filterCat" style="padding:5px 8px;font-size:12px;">
          <option value="All">All categories</option>
          <option>Food</option><option>Transport</option><option>Utilities</option><option>Shopping</option><option>Other</option>
        </select>
      </div>
      <table>
        <thead><tr><th>Item</th><th>Category</th><th>Date</th><th class="num">Amount</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table>
    </div>
  </div>
  <script>
    let items = [
      { id: 1, title: 'Fresh Market Groceries', amount: 46.50, category: 'Food', date: '2026-12-10' },
      { id: 2, title: 'Metro Transit Pass', amount: 24.00, category: 'Transport', date: '2026-12-11' },
      { id: 3, title: 'Internet Fiber Plan', amount: 55.00, category: 'Utilities', date: '2026-12-12' },
    ];
    try { const s = JSON.parse(localStorage.getItem('spark_demo_expenses') || 'null'); if (Array.isArray(s)) items = s; } catch {}
    const save = () => { try { localStorage.setItem('spark_demo_expenses', JSON.stringify(items)); } catch {} };
    function render(){
      const filter = document.getElementById('filterCat').value;
      const visible = filter === 'All' ? items : items.filter(i => i.category === filter);
      const sum = items.reduce((a,b) => a + b.amount, 0);
      document.getElementById('totalSpend').textContent = '$' + sum.toFixed(2);
      const byCat = {};
      items.forEach(i => { byCat[i.category] = (byCat[i.category] || 0) + i.amount; });
      const barsEl = document.getElementById('bars');
      barsEl.innerHTML = Object.entries(byCat).sort((a,b)=>b[1]-a[1]).map(([cat,val]) => {
        const pct = sum > 0 ? Math.round((val / sum) * 100) : 0;
        return '<div class="bar-row"><div class="bar-head"><span>'+cat+'</span><span>$'+val.toFixed(2)+' ('+pct+'%)</span></div><div class="track"><div class="fill" style="width:'+pct+'%"></div></div></div>';
      }).join('') || '<div style="font-size:12px;color:#94a3b8;">No entries yet.</div>';
      const tbody = document.getElementById('rows');
      tbody.innerHTML = '';
      visible.forEach(it => {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td></td><td></td><td></td><td class="num"></td><td><button class="del" title="Delete">×</button></td>';
        tr.children[0].textContent = it.title;
        tr.children[1].textContent = it.category;
        tr.children[2].textContent = it.date;
        tr.children[3].textContent = '$' + it.amount.toFixed(2);
        tr.querySelector('.del').onclick = () => { items = items.filter(x => x.id !== it.id); save(); render(); };
        tbody.appendChild(tr);
      });
    }
    document.getElementById('expForm').onsubmit = (e) => {
      e.preventDefault();
      const title = document.getElementById('title').value.trim();
      const amount = parseFloat(document.getElementById('amount').value);
      const category = document.getElementById('category').value;
      if (!title || isNaN(amount) || amount <= 0) return;
      items.unshift({ id: Date.now(), title, amount, category, date: new Date().toISOString().slice(0,10) });
      e.target.reset(); save(); render();
    };
    document.getElementById('filterCat').onchange = render;
    render();
  </script>
</body>
</html>`,
  },
  {
    id: 'example-smart-calculator',
    title: 'Scientific & Unit Studio',
    description:
      'All-in-one arithmetic, scientific functions, and instant length/weight/temp converter.',
    prompt:
      'Build a scientific calculator and unit converter web app with calculation history and instant metric-imperial conversion.',
    createdAt: 1733880000000,
    updatedAt: 1733880000000,
    buildSteps: [
      'Create keypad and clean readout display',
      'Implement safe expression evaluation and tape history',
      'Build real-time unit conversion panel',
    ],
    buildNotes:
      'Built a dual-panel calculator and unit converter with live calculation tape and temperature, mass, and length conversions.',
    code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Scientific & Unit Studio</title>
  <style>
    *{box-sizing:border-box;}
    body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#f8fafc;padding:24px;}
    .wrap{max-width:860px;margin:0 auto;display:grid;grid-template-columns:1fr 1fr;gap:20px;}
    @media(max-width:720px){.wrap{grid-template-columns:1fr;}}
    .card{background:#1e293b;border:1px solid #334155;border-radius:16px;padding:20px;}
    .disp{background:#0f172a;border:1px solid #334155;border-radius:12px;padding:14px;text-align:right;margin-bottom:14px;}
    .expr{font-size:12px;color:#94a3b8;min-height:18px;font-family:ui-monospace,monospace;}
    .val{font-size:28px;font-weight:700;font-variant-numeric:tabular-nums;margin-top:4px;overflow-x:auto;}
    .keys{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;}
    .k{border:1px solid #334155;background:#0f172a;color:#f8fafc;border-radius:10px;padding:12px;font-size:15px;font-weight:600;cursor:pointer;}
    .k:hover{background:#334155;}
    .k.op{color:#60a5fa;}
    .k.eq{background:#2563eb;border-color:#2563eb;color:#fff;}
    label{display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;}
    input,select{width:100%;border:1px solid #334155;background:#0f172a;color:#f8fafc;border-radius:10px;padding:10px 12px;font-size:14px;margin-bottom:12px;}
    .res-box{background:#0f172a;border:1px solid #334155;border-radius:12px;padding:14px;font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;}
    .hist{margin-top:14px;max-height:120px;overflow:auto;font-size:12px;color:#94a3b8;display:grid;gap:4px;}
  </style>
</head>
<body>
  <div class="wrap">
    <section class="card">
      <div class="disp">
        <div id="expr" class="expr"></div>
        <div id="val" class="val">0</div>
      </div>
      <div class="keys">
        <button class="k op" data-k="C">C</button>
        <button class="k op" data-k="(">(</button>
        <button class="k op" data-k=")">)</button>
        <button class="k op" data-k="/">÷</button>
        <button class="k" data-k="7">7</button><button class="k" data-k="8">8</button><button class="k" data-k="9">9</button>
        <button class="k op" data-k="*">×</button>
        <button class="k" data-k="4">4</button><button class="k" data-k="5">5</button><button class="k" data-k="6">6</button>
        <button class="k op" data-k="-">−</button>
        <button class="k" data-k="1">1</button><button class="k" data-k="2">2</button><button class="k" data-k="3">3</button>
        <button class="k op" data-k="+">+</button>
        <button class="k" data-k="0">0</button><button class="k" data-k=".">.</button>
        <button class="k op" data-k="sqrt">√x</button>
        <button class="k eq" data-k="=">=</button>
      </div>
      <div id="hist" class="hist"></div>
    </section>

    <section class="card">
      <h2 style="margin:0 0 14px;font-size:17px;">Unit Converter</h2>
      <label>Category</label>
      <select id="cat">
        <option value="length">Length (km / mi / m / ft)</option>
        <option value="mass">Mass (kg / lb / g / oz)</option>
        <option value="temp">Temperature (°C / °F / K)</option>
      </select>
      <label>Value</label>
      <input id="uVal" type="number" value="10" />
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div><label>From</label><select id="uFrom"></select></div>
        <div><label>To</label><select id="uTo"></select></div>
      </div>
      <div class="res-box" id="uOut">—</div>
    </section>
  </div>
  <script>
    let buf = '';
    const exprEl = document.getElementById('expr');
    const valEl = document.getElementById('val');
    const histEl = document.getElementById('hist');
    function safeCalc(s){
      if (!/^[0-9+\-*/().\s]+$/.test(s)) throw new Error('Invalid');
      return Function('"use strict";return (' + s + ')')();
    }
    document.querySelectorAll('.k').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.k;
        if (k === 'C'){ buf = ''; exprEl.textContent = ''; valEl.textContent = '0'; return; }
        if (k === 'sqrt'){
          try { const n = safeCalc(buf || valEl.textContent); const r = Math.sqrt(n); buf = String(r); valEl.textContent = buf; } catch { valEl.textContent = 'Error'; }
          return;
        }
        if (k === '='){
          try {
            const res = safeCalc(buf || '0');
            const clean = Number.isFinite(res) ? String(Number(res.toFixed(8))) : 'Error';
            const row = document.createElement('div');
            row.textContent = (buf || '0') + ' = ' + clean;
            histEl.prepend(row);
            exprEl.textContent = buf; buf = clean; valEl.textContent = clean;
          } catch { valEl.textContent = 'Error'; }
          return;
        }
        buf += k; valEl.textContent = buf;
      };
    });
    const UNITS = {
      length: { m:1, km:1000, mi:1609.344, ft:0.3048 },
      mass: { kg:1, g:0.001, lb:0.45359237, oz:0.0283495 },
      temp: { C:'°C', F:'°F', K:'K' }
    };
    const catEl = document.getElementById('cat'), fEl = document.getElementById('uFrom'), tEl = document.getElementById('uTo'), vEl = document.getElementById('uVal'), oEl = document.getElementById('uOut');
    function populate(){
      const keys = Object.keys(UNITS[catEl.value]);
      fEl.innerHTML = keys.map(k => '<option value="'+k+'">'+k+'</option>').join('');
      tEl.innerHTML = keys.map(k => '<option value="'+k+'">'+k+'</option>').join('');
      if (keys.length > 1) tEl.selectedIndex = 1;
      convert();
    }
    function convert(){
      const n = parseFloat(vEl.value);
      if (isNaN(n)){ oEl.textContent = '—'; return; }
      const c = catEl.value, f = fEl.value, t = tEl.value;
      let out = n;
      if (c === 'temp'){
        let cel = f === 'C' ? n : f === 'F' ? (n-32)*5/9 : n - 273.15;
        out = t === 'C' ? cel : t === 'F' ? cel*9/5 + 32 : cel + 273.15;
      } else {
        out = (n * UNITS[c][f]) / UNITS[c][t];
      }
      oEl.textContent = Number(out.toFixed(4)) + ' ' + t;
    }
    catEl.onchange = populate; fEl.onchange = convert; tEl.onchange = convert; vEl.oninput = convert;
    populate();
  </script>
</body>
</html>`,
  },
  {
    id: 'example-habit-board',
    title: '7-Day Habit Streak Board',
    description:
      'Daily habit grid with Mon–Sun toggles, streak calculation, and completion rate.',
    prompt:
      'Create a daily habit tracker app where users can add habits, toggle daily completion for the 7 days of the week, and view current streaks.',
    createdAt: 1733870000000,
    updatedAt: 1733870000000,
    buildSteps: [
      'Structure weekly 7-day completion matrix',
      'Calculate active streaks and completion totals',
      'Persist habit changes locally',
    ],
    buildNotes:
      'Built a clean weekly habit matrix tracking 7-day streaks and overall completion percentage.',
    code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>7-Day Habit Streak Board</title>
  <style>
    *{box-sizing:border-box;}
    body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;}
    .wrap{max-width:860px;margin:0 auto;display:grid;gap:16px;}
    .card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:20px;}
    .top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;}
    form{display:flex;gap:8px;}
    input{border:1px solid #cbd5e1;border-radius:10px;padding:9px 12px;font-size:13px;min-width:210px;}
    button.add{border:0;background:#2563eb;color:#fff;border-radius:10px;padding:9px 15px;font-size:13px;font-weight:600;cursor:pointer;}
    table{width:100%;border-collapse:collapse;font-size:13px;}
    th,td{padding:10px 6px;border-bottom:1px solid #f1f5f9;text-align:center;}
    th:first-child,td:first-child{text-align:left;}
    .day-btn{width:30px;height:30px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;font-weight:700;color:#fff;}
    .day-btn.on{background:#16a34a;border-color:#16a34a;}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card top">
      <div>
        <h1 style="margin:0;font-size:20px;">7-Day Habit Streak Board</h1>
        <p id="summary" style="margin:4px 0 0;font-size:13px;color:#64748b;">0% weekly completion</p>
      </div>
      <form id="hForm">
        <input id="hInput" placeholder="New daily habit..." required />
        <button class="add" type="submit">Add Habit</button>
      </form>
    </div>
    <div class="card" style="overflow-x:auto;">
      <table>
        <thead><tr><th>Habit</th><th>Mon</th><th>Tue</th><th>Wed</th><th>Thu</th><th>Fri</th><th>Sat</th><th>Sun</th><th>Streak</th><th></th></tr></thead>
        <tbody id="tbody"></tbody>
      </table>
    </div>
  </div>
  <script>
    let habits = [
      { name: 'Morning 20m Reading', days: [true,true,true,true,false,false,false] },
      { name: '2L Water Intake', days: [true,true,true,true,true,false,false] },
      { name: '30m Exercise', days: [true,false,true,true,false,false,false] },
    ];
    try { const s = JSON.parse(localStorage.getItem('spark_demo_habits') || 'null'); if (Array.isArray(s)) habits = s; } catch {}
    const save = () => { try { localStorage.setItem('spark_demo_habits', JSON.stringify(habits)); } catch {} };
    function streak(days){ let c=0, best=0; days.forEach(d=>{ if(d){c++;best=Math.max(best,c);} else c=0; }); return best; }
    function render(){
      const tb = document.getElementById('tbody'); tb.innerHTML = '';
      let done = 0, total = habits.length * 7;
      habits.forEach((h, hi) => {
        const tr = document.createElement('tr');
        const nameTd = document.createElement('td');
        nameTd.style.fontWeight = '600'; nameTd.textContent = h.name;
        tr.appendChild(nameTd);
        h.days.forEach((on, di) => {
          if (on) done++;
          const td = document.createElement('td');
          const b = document.createElement('button');
          b.className = 'day-btn' + (on ? ' on' : '');
          b.textContent = on ? '✓' : '';
          b.onclick = () => { h.days[di] = !h.days[di]; save(); render(); };
          td.appendChild(b); tr.appendChild(td);
        });
        const st = document.createElement('td'); st.textContent = streak(h.days) + 'd'; st.style.fontWeight = '600';
        const delTd = document.createElement('td');
        const del = document.createElement('button');
        del.textContent = '×'; del.style.cssText = 'border:0;background:transparent;cursor:pointer;color:#94a3b8;font-size:15px;';
        del.onclick = () => { habits.splice(hi,1); save(); render(); };
        delTd.appendChild(del);
        tr.append(st, delTd);
        tb.appendChild(tr);
      });
      const pct = total ? Math.round((done/total)*100) : 0;
      document.getElementById('summary').textContent = done + ' of ' + total + ' check-ins (' + pct + '% weekly completion)';
    }
    document.getElementById('hForm').onsubmit = (e) => {
      e.preventDefault();
      const v = document.getElementById('hInput').value.trim();
      if (!v) return;
      habits.push({ name: v, days: [false,false,false,false,false,false,false] });
      e.target.reset(); save(); render();
    };
    render();
  </script>
</body>
</html>`,
  },
];
