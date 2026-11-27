/* Block Drop — © 2026 adrian garcia */
(() => {
  'use strict';

  // ---------- Settings ----------
  const COLS = 10;
  const ROWS = 22;            // 2 hidden rows on top where pieces spawn
  const HIDDEN = 2;
  const VISIBLE = ROWS - HIDDEN;
  const NEXT_COUNT = 3;
  const LOCK_MS = 500;        // time a piece can rest on the stack before locking
  const MAX_RESETS = 15;      // moves/rotations allowed to reset the lock timer
  const CLEAR_MS = 220;       // line clear flash
  const DAS = 160;            // delay before a held left/right repeats
  const ARR = 45;             // repeat speed for left/right
  const SOFT_ARR = 35;        // repeat speed for soft drop
  const BEST_KEY = 'blockdrop.best';
  const SOUND_KEY = 'blockdrop.sound';

  const COLORS = {
    I: '#38d9f0', O: '#f5d742', T: '#b05cf0', S: '#4fdc6a',
    Z: '#f0525e', J: '#4a7bf5', L: '#f59a3a'
  };

  const SHAPES = {
    I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
    J: [[1,0,0],[1,1,1],[0,0,0]],
    L: [[0,0,1],[1,1,1],[0,0,0]],
    O: [[1,1],[1,1]],
    S: [[0,1,1],[1,1,0],[0,0,0]],
    T: [[0,1,0],[1,1,1],[0,0,0]],
    Z: [[1,1,0],[0,1,1],[0,0,0]]
  };

  // Rotation states as lists of [x, y] cells (state 0 = spawn, then clockwise).
  const ROT = {};
  for (const t in SHAPES) {
    ROT[t] = [];
    let m = SHAPES[t];
    for (let r = 0; r < 4; r++) {
      const cells = [];
      m.forEach((row, y) => row.forEach((v, x) => { if (v) cells.push([x, y]); }));
      ROT[t].push(cells);
      const n = m.length;
      const next = [];
      for (let y = 0; y < n; y++) {
        next.push([]);
        for (let x = 0; x < n; x++) next[y][x] = m[n - 1 - x][y];
      }
      m = next;
    }
  }

  // Standard wall kicks (x right, y up).
  const KICKS = {
    JLSTZ: {
      '0>1': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
      '1>0': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
      '1>2': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
      '2>1': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
      '2>3': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
      '3>2': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
      '3>0': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
      '0>3': [[0,0],[1,0],[1,1],[0,-2],[1,-2]]
    },
    I: {
      '0>1': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
      '1>0': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
      '1>2': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
      '2>1': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
      '2>3': [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
      '3>2': [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
      '3>0': [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
      '0>3': [[0,0],[-1,0],[2,0],[-1,2],[2,-1]]
    }
  };

  // ---------- Elements ----------
  const $ = (id) => document.getElementById(id);
  const wrap = $('boardWrap');
  const boardCanvas = $('board'), bctx = boardCanvas.getContext('2d');
  const holdCanvas = $('hold'), hctx = holdCanvas.getContext('2d');
  const nextCanvas = $('next'), nctx = nextCanvas.getContext('2d');
  const ui = { score: $('score'), level: $('level'), lines: $('lines'), best: $('best') };
  const overlay = $('overlay');
  const ovTitle = $('ovTitle'), ovText = $('ovText');
  const ovPrimary = $('ovPrimary'), ovSecondary = $('ovSecondary'), ovHelp = $('ovHelp');
  const pauseBtn = $('pauseBtn'), soundBtn = $('soundBtn');

  // ---------- Storage (can fail in private mode) ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* ignore */ } }
  };

  // ---------- Sound (generated, no files) ----------
  let actx = null;
  let soundOn = store.get(SOUND_KEY, '1') === '1';

  function unlockAudio() {
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { try { actx = new AC(); } catch (e) { actx = null; } }
    }
    if (actx && actx.state === 'suspended') actx.resume();
  }

  function tone(freq, dur, type = 'square', vol = 0.04, slide = 0, delay = 0) {
    if (!soundOn || !actx) return;
    const t = actx.currentTime + delay;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  const sfx = {
    move:   () => tone(260, 0.025, 'square', 0.015),
    rotate: () => tone(520, 0.04, 'square', 0.025),
    hold:   () => tone(380, 0.07, 'sine', 0.06, 1.4),
    lock:   () => tone(150, 0.07, 'triangle', 0.09),
    hard:   () => tone(180, 0.12, 'triangle', 0.12, 0.4),
    clear:  (n) => [523, 659, 784, 1047].slice(0, Math.max(1, n))
                     .forEach((f, i) => tone(f, 0.12, 'square', 0.035, 0, i * 0.06)),
    level:  () => [660, 880, 1320].forEach((f, i) => tone(f, 0.1, 'triangle', 0.06, 0, i * 0.07)),
    over:   () => tone(330, 0.7, 'sawtooth', 0.05, 0.25)
  };

  // ---------- Game state ----------
  let board = newBoard();
  let cur = null, holdType = null, holdUsed = false;
  let queue = [], bag = [];
  let score = 0, lines = 0, level = 1, combo = -1, b2b = false;
  let best = parseInt(store.get(BEST_KEY, '0'), 10) || 0;
  let state = 'menu'; // menu | playing | paused | over
  let dropTimer = 0, lockTimer = 0, lockResets = 0, lowestY = 0, lastRotate = false;
  let clearing = null;
  let popups = [];
  let cell = 24, dpr = 1;
  let last = performance.now();

  function emptyRow() { return new Array(COLS).fill(null); }
  function newBoard() { const b = []; for (let i = 0; i < ROWS; i++) b.push(emptyRow()); return b; }

  function nextType() {
    while (queue.length < NEXT_COUNT + 1) {
      if (!bag.length) {
        bag = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
      }
      queue.push(bag.pop());
    }
    return queue.shift();
  }

  function collides(type, r, x, y) {
    for (const [cx, cy] of ROT[type][r]) {
      const px = x + cx, py = y + cy;
      if (px < 0 || px >= COLS || py < 0 || py >= ROWS) return true;
      if (board[py][px]) return true;
    }
    return false;
  }

  function spawn(type) {
    cur = { type, r: 0, x: type === 'O' ? 4 : 3, y: 1 };
    if (collides(type, 0, cur.x, cur.y)) {
      cur.y = 0;
      if (collides(type, 0, cur.x, cur.y)) { gameOver(); return false; }
    }
    dropTimer = 0; lockTimer = 0; lockResets = 0; lowestY = cur.y; lastRotate = false;
    return true;
  }

  function spawnNext() { holdUsed = false; spawn(nextType()); }

  function onGround() { return collides(cur.type, cur.r, cur.x, cur.y + 1); }

  // A move or rotation while resting on the stack buys more time (limited).
  function afterShift() {
    if (onGround() && lockResets < MAX_RESETS) { lockTimer = 0; lockResets++; }
  }

  function tryMove(dx, dy) {
    if (!cur || collides(cur.type, cur.r, cur.x + dx, cur.y + dy)) return false;
    cur.x += dx; cur.y += dy;
    if (cur.y > lowestY) { lowestY = cur.y; lockResets = 0; }
    if (dx) afterShift();
    lastRotate = false;
    return true;
  }

  function rotate(dir) {
    if (!cur || cur.type === 'O') return false;
    const from = cur.r, to = (from + dir + 4) % 4;
    const table = cur.type === 'I' ? KICKS.I : KICKS.JLSTZ;
    for (const [kx, ky] of table[from + '>' + to]) {
      const nx = cur.x + kx, ny = cur.y - ky;
      if (!collides(cur.type, to, nx, ny)) {
        cur.x = nx; cur.y = ny; cur.r = to;
        if (cur.y > lowestY) { lowestY = cur.y; lockResets = 0; }
        afterShift();
        lastRotate = true;
        sfx.rotate();
        return true;
      }
    }
    return false;
  }

  function softDrop() {
    if (tryMove(0, 1)) { score += 1; dropTimer = 0; updateUI(); return true; }
    return false;
  }

  function hardDrop() {
    if (!cur) return;
    let d = 0;
    while (!collides(cur.type, cur.r, cur.x, cur.y + 1)) { cur.y++; d++; }
    if (d > 0) lastRotate = false;
    score += d * 2;
    sfx.hard();
    lockPiece();
  }

  function doHold() {
    if (!cur || holdUsed) return;
    const t = cur.type;
    holdUsed = true;
    sfx.hold();
    if (holdType) { const h = holdType; holdType = t; spawn(h); }
    else { holdType = t; spawn(nextType()); }
  }

  // T-spin: last action was a rotation and 3 of the 4 corners around the T are filled.
  function isTSpin() {
    if (cur.type !== 'T' || !lastRotate) return false;
    let n = 0;
    for (const [cx, cy] of [[0, 0], [2, 0], [0, 2], [2, 2]]) {
      const px = cur.x + cx, py = cur.y + cy;
      if (px < 0 || px >= COLS || py < 0 || py >= ROWS || board[py][px]) n++;
    }
    return n >= 3;
  }

  function lockPiece() {
    const tspin = isTSpin();
    let allHidden = true;
    for (const [cx, cy] of ROT[cur.type][cur.r]) {
      const py = cur.y + cy;
      board[py][cur.x + cx] = cur.type;
      if (py >= HIDDEN) allHidden = false;
    }
    cur = null;

    const full = [];
    for (let y = 0; y < ROWS; y++) if (board[y].every(Boolean)) full.push(y);

    award(full.length, tspin);

    if (full.length) {
      clearing = { rows: full, t: 0 };
      sfx.clear(full.length);
    } else {
      sfx.lock();
      if (allHidden) { gameOver(); return; }
      spawnNext();
    }
    updateUI();
  }

  function award(n, tspin) {
    const names = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'QUAD'];
    let pts = 0, label = '';
    if (tspin) { pts = [400, 800, 1200, 1600][n]; label = 'T-SPIN' + (n ? ' ' + names[n] : ''); }
    else if (n) { pts = [0, 100, 300, 500, 800][n]; label = n === 4 ? 'QUAD!' : n > 1 ? names[n] : ''; }

    if (n > 0) {
      const hard = n === 4 || tspin;
      if (hard && b2b) { pts = Math.floor(pts * 1.5); label = 'B2B ' + label; }
      b2b = hard;
      combo++;
    } else {
      combo = -1;
    }

    score += pts * level;
    if (combo > 0) { score += 50 * combo * level; }
    if (label) popup(label);
    if (combo > 0) popup('COMBO ×' + combo);

    if (n) {
      lines += n;
      const newLevel = Math.floor(lines / 10) + 1;
      if (newLevel > level) { level = newLevel; popup('LEVEL ' + level); sfx.level(); }
    }
  }

  function finishClear() {
    const rows = new Set(clearing.rows);
    board = board.filter((_, i) => !rows.has(i));
    while (board.length < ROWS) board.unshift(emptyRow());
    clearing = null;
    if (board.every((r) => r.every((c) => !c))) {
      score += 2000 * level;
      popup('PERFECT CLEAR');
      updateUI();
    }
    spawnNext();
  }

  function popup(text) {
    popups.push({ text, t: 0 });
    if (popups.length > 3) popups.shift();
  }

  function gravityMs() {
    const l = Math.min(level, 20) - 1;
    return Math.pow(0.8 - l * 0.007, l) * 1000;
  }

  function update(dt) {
    for (const p of popups) p.t += dt;
    popups = popups.filter((p) => p.t < 1100);
    if (state !== 'playing') return;

    if (clearing) {
      clearing.t += dt;
      if (clearing.t >= CLEAR_MS) finishClear();
      return;
    }
    if (!cur) return;

    const g = gravityMs();
    dropTimer += dt;
    while (dropTimer >= g) {
      dropTimer -= g;
      if (!tryMove(0, 1)) { dropTimer = 0; break; }
    }

    if (onGround()) {
      lockTimer += dt;
      if (lockTimer >= LOCK_MS) lockPiece();
    } else {
      lockTimer = 0;
    }
  }

  // ---------- Game flow ----------
  function startGame() {
    unlockAudio();
    stopAllRepeats();
    board = newBoard();
    queue = []; bag = [];
    holdType = null; holdUsed = false;
    score = 0; lines = 0; level = 1; combo = -1; b2b = false;
    clearing = null; popups = [];
    state = 'playing';
    hideOverlay();
    spawnNext();
    updateUI();
    last = performance.now();
  }

  function gameOver() {
    state = 'over';
    cur = null;
    stopAllRepeats();
    sfx.over();
    const isBest = score > best;
    if (isBest) { best = score; store.set(BEST_KEY, best); }
    updateUI();
    showOverlay('over', isBest);
  }

  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    stopAllRepeats();
    showOverlay('paused');
  }

  function resume() {
    if (state !== 'paused') return;
    unlockAudio();
    state = 'playing';
    hideOverlay();
    last = performance.now();
  }

  function showOverlay(kind, isBest) {
    overlay.classList.remove('hidden');
    ovSecondary.classList.add('hidden');
    ovHelp.classList.toggle('hidden', kind === 'over');
    if (kind === 'menu') {
      ovTitle.textContent = 'BLOCK DROP';
      ovText.textContent = best ? 'Best: ' + best.toLocaleString() : 'Stack the blocks. Clear the lines.';
      ovPrimary.textContent = 'Play';
      ovPrimary.onclick = startGame;
    } else if (kind === 'paused') {
      ovTitle.textContent = 'PAUSED';
      ovText.textContent = 'Score: ' + score.toLocaleString();
      ovPrimary.textContent = 'Resume';
      ovPrimary.onclick = resume;
      ovSecondary.textContent = 'Restart';
      ovSecondary.onclick = startGame;
      ovSecondary.classList.remove('hidden');
    } else {
      ovTitle.textContent = 'GAME OVER';
      ovText.textContent = (isBest && score > 0 ? 'New best! ' : '') + 'Score: ' + score.toLocaleString();
      ovPrimary.textContent = 'Play again';
      ovPrimary.onclick = startGame;
    }
  }

  function hideOverlay() { overlay.classList.add('hidden'); }

  function updateUI() {
    ui.score.textContent = score.toLocaleString();
    ui.level.textContent = level;
    ui.lines.textContent = lines;
    ui.best.textContent = Math.max(best, score).toLocaleString();
  }

  // ---------- Drawing ----------
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawBlock(c, x, y, s, color) {
    const p = Math.max(1, s * 0.05);
    const r = Math.max(2, s * 0.18);
    c.fillStyle = color;
    roundRect(c, x + p, y + p, s - 2 * p, s - 2 * p, r);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.25)';
    roundRect(c, x + p * 2.5, y + p * 2.5, s - p * 5, (s - p * 5) * 0.38, r * 0.7);
    c.fill();
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(x + p * 2.5, y + s - p * 2.5 - s * 0.12, s - p * 5, s * 0.12);
  }

  function drawGhost(c, x, y, s, color) {
    const p = Math.max(1, s * 0.08);
    const r = Math.max(2, s * 0.18);
    c.globalAlpha = 0.16;
    c.fillStyle = color;
    roundRect(c, x + p, y + p, s - 2 * p, s - 2 * p, r);
    c.fill();
    c.globalAlpha = 0.6;
    c.strokeStyle = color;
    c.lineWidth = Math.max(1, s * 0.06);
    c.stroke();
    c.globalAlpha = 1;
  }

  function draw() {
    const c = bctx, w = cell * COLS, h = cell * VISIBLE;
    c.fillStyle = '#0f1326';
    c.fillRect(0, 0, w, h);

    c.strokeStyle = 'rgba(255,255,255,0.045)';
    c.lineWidth = 1;
    c.beginPath();
    for (let x = 1; x < COLS; x++) { c.moveTo(x * cell + 0.5, 0); c.lineTo(x * cell + 0.5, h); }
    for (let y = 1; y < VISIBLE; y++) { c.moveTo(0, y * cell + 0.5); c.lineTo(w, y * cell + 0.5); }
    c.stroke();

    for (let y = HIDDEN; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const t = board[y][x];
        if (t) drawBlock(c, x * cell, (y - HIDDEN) * cell, cell, COLORS[t]);
      }
    }

    if (clearing) {
      const a = Math.max(0, 1 - clearing.t / CLEAR_MS);
      c.fillStyle = 'rgba(255,255,255,' + (0.9 * a).toFixed(3) + ')';
      for (const y of clearing.rows) if (y >= HIDDEN) c.fillRect(0, (y - HIDDEN) * cell, w, cell);
    }

    if (cur) {
      let gy = cur.y;
      while (!collides(cur.type, cur.r, cur.x, gy + 1)) gy++;
      const cells = ROT[cur.type][cur.r];
      const color = COLORS[cur.type];
      if (gy !== cur.y) {
        for (const [cx, cy] of cells) {
          if (gy + cy >= HIDDEN) drawGhost(c, (cur.x + cx) * cell, (gy + cy - HIDDEN) * cell, cell, color);
        }
      }
      for (const [cx, cy] of cells) {
        if (cur.y + cy >= HIDDEN) drawBlock(c, (cur.x + cx) * cell, (cur.y + cy - HIDDEN) * cell, cell, color);
      }
    }

    if (popups.length) {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '900 ' + Math.round(cell * 0.8) + 'px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
      c.lineJoin = 'round';
      popups.forEach((p, i) => {
        const a = p.t < 800 ? 1 : Math.max(0, 1 - (p.t - 800) / 300);
        const y = h * 0.36 + i * cell * 1.1 - (p.t / 1100) * cell;
        c.globalAlpha = a;
        c.lineWidth = Math.max(3, cell * 0.2);
        c.strokeStyle = 'rgba(5,7,18,0.85)';
        c.strokeText(p.text, w / 2, y, w * 0.94);
        c.fillStyle = '#ffffff';
        c.fillText(p.text, w / 2, y, w * 0.94);
      });
      c.globalAlpha = 1;
    }

    drawSide();
  }

  function drawPreview(c, type, cx, cy, s, alpha) {
    const cells = ROT[type][0];
    let minX = 9, maxX = 0, minY = 9, maxY = 0;
    for (const [x, y] of cells) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const ox = cx - ((maxX - minX + 1) * s) / 2 - minX * s;
    const oy = cy - ((maxY - minY + 1) * s) / 2 - minY * s;
    c.globalAlpha = alpha;
    for (const [x, y] of cells) drawBlock(c, ox + x * s, oy + y * s, s, COLORS[type]);
    c.globalAlpha = 1;
  }

  function drawSide() {
    const hw = holdCanvas._w, hh = holdCanvas._h;
    hctx.clearRect(0, 0, hw, hh);
    const hs = Math.min(hw / 4.4, hh / 2.4);
    if (holdType) drawPreview(hctx, holdType, hw / 2, hh / 2, hs, holdUsed ? 0.3 : 1);

    const nw = nextCanvas._w, nh = nextCanvas._h;
    nctx.clearRect(0, 0, nw, nh);
    const slot = nh / NEXT_COUNT;
    const ns = Math.min(nw / 4.4, slot / 2.4);
    if (state !== 'menu') {
      queue.slice(0, NEXT_COUNT).forEach((t, i) => {
        drawPreview(nctx, t, nw / 2, slot * i + slot / 2, i === 0 ? ns : ns * 0.82, i === 0 ? 1 : 0.75);
      });
    }
  }

  function sizeCanvas(canvas, ctx, w, h) {
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    canvas._w = w;
    canvas._h = h;
  }

  function resize() {
    dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = wrap.clientWidth, h = wrap.clientHeight;
    cell = Math.max(8, Math.floor(Math.min(w / COLS, h / VISIBLE)));
    sizeCanvas(boardCanvas, bctx, cell * COLS, cell * VISIBLE);
    overlay.style.width = cell * COLS + 'px';
    overlay.style.height = cell * VISIBLE + 'px';

    const sideW = holdCanvas.parentElement.clientWidth - 16;
    const sideH = holdCanvas.closest('.side').clientHeight;
    const holdH = Math.round(Math.min(sideW * 0.62, sideH * 0.12));
    const nextH = Math.round(Math.min(sideW * 0.55 * NEXT_COUNT, sideH * 0.3));
    sizeCanvas(holdCanvas, hctx, sideW, holdH);
    sizeCanvas(nextCanvas, nctx, sideW, nextH);
    draw();
  }

  // ---------- Input: shared actions with auto-repeat ----------
  const REPEAT = { left: [DAS, ARR], right: [DAS, ARR], soft: [SOFT_ARR, SOFT_ARR] };
  const reps = {};

  function act(a) {
    if (a === 'pause') {
      if (state === 'playing') pause(); else if (state === 'paused') resume();
      return;
    }
    if (state !== 'playing' || !cur) return;
    switch (a) {
      case 'left': if (tryMove(-1, 0)) sfx.move(); break;
      case 'right': if (tryMove(1, 0)) sfx.move(); break;
      case 'soft': softDrop(); break;
      case 'cw': rotate(1); break;
      case 'ccw': rotate(-1); break;
      case 'hard': hardDrop(); break;
      case 'hold': doHold(); break;
    }
  }

  function press(a) {
    const cfg = REPEAT[a];
    if (!cfg) { act(a); return; }
    if (a === 'left') release('right');
    if (a === 'right') release('left');
    release(a);
    act(a);
    const r = {};
    reps[a] = r;
    const tick = () => { act(a); r.t = setTimeout(tick, cfg[1]); };
    r.t = setTimeout(tick, cfg[0]);
  }

  function release(a) {
    const r = reps[a];
    if (r) { clearTimeout(r.t); delete reps[a]; }
  }

  function stopAllRepeats() { for (const a in reps) release(a); }

  // On-screen buttons
  document.querySelectorAll('.btn[data-action]').forEach((btn) => {
    const a = btn.dataset.action;
    let active = false;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      unlockAudio();
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      active = true;
      btn.classList.add('pressed');
      press(a);
    });
    const up = () => {
      if (!active) return;
      active = false;
      btn.classList.remove('pressed');
      release(a);
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  // Gestures on the board
  let gest = null;
  wrap.addEventListener('pointerdown', (e) => {
    if (state !== 'playing') return;
    e.preventDefault();
    unlockAudio();
    try { wrap.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const now = performance.now();
    gest = { id: e.pointerId, x0: e.clientX, y0: e.clientY, ax: e.clientX, ay: e.clientY,
             t0: now, axis: null, trail: [[e.clientY, now]] };
  });

  wrap.addEventListener('pointermove', (e) => {
    if (!gest || e.pointerId !== gest.id) return;
    const now = performance.now();
    gest.trail.push([e.clientY, now]);
    while (gest.trail.length > 2 && now - gest.trail[0][1] > 100) gest.trail.shift();

    const tdx = e.clientX - gest.x0, tdy = e.clientY - gest.y0;
    if (!gest.axis) {
      if (Math.hypot(tdx, tdy) < 10) return;
      gest.axis = Math.abs(tdx) > Math.abs(tdy) ? 'x' : 'y';
    }
    const step = cell * 0.9;
    if (gest.axis === 'x') {
      let dx = e.clientX - gest.ax;
      while (dx >= step) { act('right'); gest.ax += step; dx -= step; }
      while (dx <= -step) { act('left'); gest.ax -= step; dx += step; }
    } else {
      let dy = e.clientY - gest.ay;
      while (dy >= step) { act('soft'); gest.ay += step; dy -= step; }
    }
  });

  const endGesture = (e) => {
    if (!gest || e.pointerId !== gest.id) return;
    const g = gest;
    gest = null;
    if (e.type === 'pointercancel' || state !== 'playing') return;
    const now = performance.now();
    const tdy = e.clientY - g.y0;
    const first = g.trail[0];
    const vy = (e.clientY - first[0]) / Math.max(1, now - first[1]); // px per ms
    if (!g.axis) {
      if (now - g.t0 < 350) act('cw');
      return;
    }
    if (g.axis === 'y') {
      if (tdy > cell * 1.5 && vy > 0.8) act('hard');
      else if (tdy < -cell * 2 && vy < -0.4) act('hold');
    }
  };
  wrap.addEventListener('pointerup', endGesture);
  wrap.addEventListener('pointercancel', endGesture);

  // Keyboard (for testing on a computer or with a keyboard)
  const KEYS = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'soft',
    ArrowUp: 'cw', KeyX: 'cw', KeyZ: 'ccw', ControlLeft: 'ccw',
    Space: 'hard', KeyC: 'hold', ShiftLeft: 'hold', ShiftRight: 'hold',
    KeyP: 'pause', Escape: 'pause'
  };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Enter' && state !== 'playing') { e.preventDefault(); ovPrimary.click(); return; }
    const a = KEYS[e.code];
    if (!a) return;
    e.preventDefault();
    if (e.repeat) return;
    unlockAudio();
    press(a);
  });
  window.addEventListener('keyup', (e) => {
    const a = KEYS[e.code];
    if (a) release(a);
  });

  // Side buttons
  pauseBtn.addEventListener('click', () => act('pause'));

  const SOUND_ON_ICON = '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';
  const SOUND_OFF_ICON = '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
  function renderSoundBtn() { soundBtn.innerHTML = soundOn ? SOUND_ON_ICON : SOUND_OFF_ICON; }
  soundBtn.addEventListener('click', () => {
    soundOn = !soundOn;
    store.set(SOUND_KEY, soundOn ? '1' : '0');
    if (soundOn) { unlockAudio(); sfx.rotate(); }
    renderSoundBtn();
  });

  // Stop the page from scrolling, zooming or bouncing on iPhone
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  // Pause when the app goes to the background
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('blur', () => stopAllRepeats());

  // ---------- Start ----------
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(wrap);
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  renderSoundBtn();
  updateUI();
  showOverlay('menu');
  resize();

  function frame(now) {
    const dt = Math.min(100, now - last);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Offline support
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* ignore */ });
    });
  }
})();
