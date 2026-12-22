// Cava 酒窖大逃脫 — a warm sake-cellar escape room in one frame.
// Three locks, all visible at once: find the brass key behind a bottle,
// read the code hidden on three big sake labels and punch it into the
// chunky keypad, then light four lanterns in paw-print order to open
// the cellar door. Hints are always available, there is no fail state,
// and finishing always pays. Mouse, touch and keyboard all work.

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const AUTOTEST = params.has('autotest');

const COL = {
  bg: '#17100b', wall: '#2b1d12', wall2: '#3a2817', wood: '#5a3d22', woodDark: '#3d2812',
  ivory: '#f3e9d2', cream: '#e8d9b8', bronze: '#c9973f', bronzeLight: '#e8bd6a',
  red: '#b03a2e', redBright: '#e0563f', pink: '#e88ca0', amber: '#f0a840',
  ink: '#241708', dim: '#a68d64', panel: 'rgba(23,14,7,0.88)',
};

const catImg = new Image(); catImg.src = './assets/cat.webp';
const sharkImg = new Image(); sharkImg.src = './assets/shark.webp';

// ---------- state ----------
const CODE = [4, 1, 9];
const LABELS = [
  { name: '雪月', sub: '純米大吟釀', num: 4, tone: '#e8dcc0' },
  { name: '櫻', sub: '特別純米', num: 1, tone: '#f2d7d5' },
  { name: '海', sub: '山廢仕込', num: 9, tone: '#d9e2e8' },
];
const LANTERN_ORDER = [2, 0, 3, 1]; // paw-print order, lantern indexes left to right
const KEY_BOTTLE = 6; // row 1, col 2 in the 4x3 rack

let S;
function reset() {
  S = {
    mode: 'title', // title | play | win
    stage: 1, // 1 key, 2 code, 3 lanterns, 4 door open
    startedAt: 0, elapsed: 0, hints: 0, clicks: 0,
    bottleClicks: 0, wobble: {}, foundKey: false,
    codeEntry: [], codeShake: 0, codeDone: false,
    lanternLit: [], lanternStep: 0, lanternFlash: -1, lanternFlashAt: 0, replayAt: 0,
    hintPulseUntil: 0, hintTarget: null, lastActionAt: performance.now(),
    message: '', messageUntil: 0, paused: false, sound: true,
    confetti: [], doorOpen: 0, winAt: 0, hover: null,
  };
}
reset();

function say(text, ms = 2600) {
  S.message = text; S.messageUntil = performance.now() + ms;
  statusEl.textContent = text;
}
function objective() {
  if (S.mode === 'title') return 'Cava 把出口鎖匙藏起咗，開三把鎖逃出酒窖';
  if (S.mode === 'win') return '逃出成功，Cava 話下次再玩';
  if (S.stage === 1) return '第 1 步：撳左邊酒架嘅酒樽，搵銅鎖匙，爪印會帶路';
  if (S.stage === 2) return '第 2 步：由左至右讀三張標籤嘅紅色大數字，撳密碼盤';
  if (S.stage === 3) return '第 3 步：跟燈籠旁邊爪印號碼 1 2 3 4 點燈';
  return '門開咗，走啦';
}

// ---------- sound ----------
let AC = null;
function beep(freq, dur = 0.12, type = 'sine', gain = 0.05, when = 0) {
  if (!S.sound) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t = AC.currentTime + when;
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* silent */ }
}
const sClick = () => beep(520, 0.07, 'triangle', 0.04);
const sGood = () => { beep(660, 0.12, 'sine', 0.06); beep(880, 0.16, 'sine', 0.06, 0.1); beep(1320, 0.22, 'sine', 0.05, 0.2); };
const sBad = () => beep(180, 0.18, 'sawtooth', 0.03);
const sFlame = (i) => beep(440 + i * 110, 0.2, 'sine', 0.06);

// ---------- layout ----------
const rack = { x: 56, y: 196, w: 392, h: 348 };
const bottleAt = (i) => {
  const col = i % 4, row = Math.floor(i / 4);
  return { x: rack.x + 26 + col * 92, y: rack.y + 34 + row * 108, w: 64, h: 92 };
};
const labelAt = (i) => ({ x: 492 + i * 118, y: 210, w: 104, h: 150 });
const keypad = { x: 488, y: 382, w: 348, h: 216 };
const keyAt = (n) => { // 1..9, then clear 0 enter row
  const idx = n === 'C' ? 9 : n === 0 ? 10 : n === 'E' ? 11 : n - 1;
  const col = idx % 3, row = Math.floor(idx / 3);
  return { x: keypad.x + 10 + col * 110, y: keypad.y + 50 + row * 40, w: 104, h: 37 };
};
const lanternAt = (i) => ({ x: [150, 430, 830, 1096][i], y: 128, r: 44 });
const door = { x: 1072, y: 196, w: 152, h: 392 };
const btnHint = { x: 1036, y: 616, w: 196, h: 60 };
const btnPlay = { x: 490, y: 520, w: 300, h: 72 };
const btnAgain = { x: 490, y: 540, w: 300, h: 64 };
const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

// ---------- actions ----------
function startGame() {
  const keepSound = S.sound;
  reset(); S.sound = keepSound;
  S.mode = 'play'; S.startedAt = performance.now(); S.lastActionAt = performance.now();
  say('酒窖門鎖死咗，Cava 匿埋笑緊。先搵銅鎖匙');
  sGood();
}
function useHint() {
  if (S.mode !== 'play') return;
  S.hints++; S.hintPulseUntil = performance.now() + 5500; S.lastActionAt = performance.now();
  if (S.stage === 1) { S.hintTarget = 'bottle'; say('提示：爪印最密嗰支酒樽後面有嘢'); }
  else if (S.stage === 2) { S.hintTarget = 'labels'; say('提示：由左至右讀標籤大數字，' + CODE.join(' ')); }
  else if (S.stage === 3) { S.hintTarget = 'lantern'; S.replayAt = performance.now(); say('提示：睇住燈籠閃嘅次序，跟住點'); }
  beep(740, 0.12, 'triangle', 0.05);
}
function clickBottle(i) {
  if (S.stage !== 1) { say(S.foundKey ? '鎖匙已經喺手，酒樽唔使再撳' : '先開咗呢把鎖先'); return; }
  S.bottleClicks++;
  if (i === KEY_BOTTLE) {
    S.foundKey = true; S.stage = 2; sGood();
    say('搵到銅鎖匙！第一把鎖開咗，睇標籤入密碼');
  } else {
    S.wobble[i] = performance.now(); sClick();
    say(S.bottleClicks >= 1 ? '呢支唔係，留意邊支酒樽發緊金光，爪印指住佢' : '呢支後面冇嘢，再試其他');
  }
}
function pressKey(n) {
  if (S.stage !== 2) { say(S.codeDone ? '密碼鎖已經開咗' : '密碼盤未通電，先搵鎖匙'); return; }
  if (n === 'C') { S.codeEntry = []; sClick(); return; }
  if (n === 'E') { checkCode(); return; }
  if (S.codeEntry.length < 3) { S.codeEntry.push(n); beep(600 + n * 30, 0.08, 'triangle', 0.05); }
  if (S.codeEntry.length === 3) checkCode();
}
function checkCode() {
  if (S.codeEntry.join('') === CODE.join('')) {
    S.codeDone = true; S.stage = 3; S.replayAt = performance.now(); sGood();
    say('密碼啱晒！第二把鎖開咗，睇燈籠次序');
  } else {
    S.codeShake = performance.now(); S.codeEntry = []; sBad();
    say('密碼唔啱，標籤數字由左至右再睇清楚');
  }
}
function clickLantern(i) {
  if (S.stage !== 3) { say('燈籠未點得住，先開頭兩把鎖'); return; }
  if (S.lanternLit.includes(i)) return;
  if (i === LANTERN_ORDER[S.lanternStep]) {
    S.lanternLit.push(i); S.lanternStep++; sFlame(i);
    if (S.lanternStep === 4) {
      S.stage = 4; S.mode = 'win'; S.winAt = performance.now();
      S.elapsed = (S.winAt - S.startedAt) / 1000;
      spawnConfetti(); sGood();
      say('四盞燈籠全亮，酒窖門開咗！');
    } else say('點著咗，仲有 ' + (4 - S.lanternStep) + ' 盞');
  } else {
    sBad(); S.lanternLit = []; S.lanternStep = 0; S.replayAt = performance.now();
    say('次序唔啱，燈籠熄晒，睇多次爪印次序');
  }
}
function spawnConfetti() {
  const tones = [COL.bronzeLight, COL.redBright, COL.pink, COL.ivory, COL.amber];
  for (let i = 0; i < 340; i++) {
    S.confetti.push({
      x: door.x + door.w / 2 + (Math.random() - 0.5) * 220, y: door.y + 60 + Math.random() * 120,
      vx: (Math.random() - 0.5) * 3.4, vy: -1 - Math.random() * 3,
      s: 4 + Math.random() * 7, tone: tones[i % tones.length], rot: Math.random() * 6.28,
    });
  }
}
function handleClick(p) {
  S.clicks++; S.lastActionAt = performance.now();
  if (S.mode === 'title') { if (inRect(p, btnPlay)) startGame(); return; }
  if (S.mode === 'win') { if (inRect(p, btnAgain)) startGame(); return; }
  if (S.paused) { S.paused = false; return; }
  if (inRect(p, btnHint)) { useHint(); return; }
  for (let i = 0; i < 4; i++) {
    const l = lanternAt(i);
    if (Math.hypot(p.x - l.x, p.y - l.y) < l.r + 30) { clickLantern(i); return; }
  }
  for (let i = 0; i < 12; i++) { const b=bottleAt(i); if (inRect(p,{x:b.x-16,y:b.y-16,w:b.w+32,h:b.h+26})) { clickBottle(i); return; } }
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, 'E']) {
    if (inRect(p, keyAt(n))) { pressKey(n); return; }
  }
  if (inRect(p, door)) {
    say(S.stage >= 4 ? '門開咗，走啦' : '門仲鎖住，開晒三把鎖先走得');
    sClick();
  }
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, tone, align = 'center', weight = '700') {
  ctx.fillStyle = tone; ctx.font = weight + ' ' + size + 'px "Noto Sans TC", "PingFang TC", sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y);
}
function paw(x, y, s, tone, alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = tone;
  ctx.beginPath(); ctx.ellipse(x, y + s * 0.35, s * 0.55, s * 0.42, 0, 0, 6.29); ctx.fill();
  for (const [dx, dy] of [[-0.62, -0.25], [-0.22, -0.5], [0.22, -0.5], [0.62, -0.25]]) {
    ctx.beginPath(); ctx.ellipse(x + dx * s, y + dy * s, s * 0.2, s * 0.27, 0, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}
function pulseRing(x, y, r, now) {
  const t = (now % 1200) / 1200;
  ctx.save(); ctx.strokeStyle = COL.bronzeLight; ctx.lineWidth = 3;
  ctx.globalAlpha = 0.9 - t * 0.7;
  ctx.beginPath(); ctx.arc(x, y, r + t * 16, 0, 6.29); ctx.stroke(); ctx.restore();
}
function hintActive(target, now) {
  if (now < S.hintPulseUntil && S.hintTarget === target) return true;
  if (S.mode === 'play' && now - S.lastActionAt > 6000) {
    if (target === 'bottle' && S.stage === 1) return true;
    if (target === 'labels' && S.stage === 2) return true;
    if (target === 'lantern' && S.stage === 3) return true;
  }
  return false;
}

function drawRoom(now) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#241708'); g.addColorStop(0.55, COL.wall); g.addColorStop(1, '#1c1108');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // wall planks and warm glow
  ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 2;
  for (let x = 0; x < W; x += 86) { ctx.beginPath(); ctx.moveTo(x, 84); ctx.lineTo(x, 600); ctx.stroke(); }
  const glow = ctx.createRadialGradient(640, 300, 60, 640, 300, 760);
  glow.addColorStop(0, 'rgba(240,168,64,0.20)'); glow.addColorStop(1, 'rgba(240,168,64,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  // floor
  ctx.fillStyle = '#2e1e0f'; ctx.fillRect(0, 600, W, 120);
  ctx.strokeStyle = 'rgba(201,151,63,0.25)';
  for (let x = -100; x < W; x += 110) { ctx.beginPath(); ctx.moveTo(x, 720); ctx.lineTo(x + 70, 600); ctx.stroke(); }
  ctx.fillStyle = 'rgba(201,151,63,0.5)'; ctx.fillRect(0, 598, W, 3);
  // hanging sign
  rr(540, 94, 200, 40, 8); ctx.fillStyle = '#3d2812'; ctx.fill();
  ctx.strokeStyle = COL.bronze; ctx.lineWidth = 2; ctx.stroke();
  text('CAVA 酒窖', 640, 115, 24, COL.bronzeLight);
  paw(562, 114, 11, COL.pink); paw(718, 114, 11, COL.pink);
  // string lights and background barrels for a richer cellar
  for (let i = 0; i < 18; i++) {
    const x = 40 + i * 70, y = 96 + Math.sin(i * 1.3) * 10;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.moveTo(x - 35, y - 8); ctx.quadraticCurveTo(x, y + 12, x + 35, y - 8); ctx.stroke();
    ctx.fillStyle = i % 3 ? COL.amber : COL.redBright;
    ctx.beginPath(); ctx.arc(x, y + 8, 5, 0, 6.29); ctx.fill();
  }
  for (const bx of [18, 1188]) {
    ctx.fillStyle = '#4a2e15'; rr(bx, 500, 74, 100, 14); ctx.fill();
    ctx.strokeStyle = COL.bronze; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(bx, 532); ctx.lineTo(bx + 74, 532); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx, 568); ctx.lineTo(bx + 74, 568); ctx.stroke();
  }
  // floor paw trail and drifting dust
  for (let i = 0; i < 7; i++) paw(180 + i * 130, 632 + (i % 2) * 26, 12, COL.pink, 0.28);
  for (let i = 0; i < 42; i++) {
    const dx = (i * 173 + Math.sin(now / 1400 + i) * 18) % W;
    const dy = 110 + ((i * 97 + now / 90) % 470);
    ctx.fillStyle = 'rgba(255,214,140,0.35)';
    ctx.beginPath(); ctx.arc(dx, dy, 2, 0, 6.29); ctx.fill();
  }
}

function drawLanterns(now) {
  // replay flash sequence
  let flash = -1;
  if (S.replayAt && now - S.replayAt < 2600 && S.stage === 3) {
    flash = LANTERN_ORDER[Math.floor((now - S.replayAt) / 620)] ?? -1;
  }
  for (let i = 0; i < 4; i++) {
    const l = lanternAt(i);
    const lit = S.lanternLit.includes(i) || S.mode === 'win';
    const flashing = flash === i;
    ctx.strokeStyle = '#120b05'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(l.x, 84); ctx.lineTo(l.x, l.y - l.r - 8); ctx.stroke();
    if (lit || flashing) {
      const gg = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, 92);
      gg.addColorStop(0, 'rgba(255,190,80,0.75)'); gg.addColorStop(1, 'rgba(255,190,80,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(l.x, l.y, 92, 0, 6.29); ctx.fill();
    }
    const sway = Math.sin(now / 900 + i * 1.7) * 3;
    ctx.save(); ctx.translate(l.x + sway, l.y);
    ctx.fillStyle = lit || flashing ? '#e0563f' : '#7a3226';
    ctx.beginPath(); ctx.ellipse(0, 0, l.r, l.r * 0.88, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(90,20,10,0.65)'; ctx.lineWidth = 2;
    for (const k of [-0.6, -0.3, 0, 0.3, 0.6]) {
      ctx.beginPath(); ctx.ellipse(0, 0, Math.abs(k) * l.r + 4, l.r * 0.88, 0, 0, 6.29); ctx.stroke();
    }
    ctx.fillStyle = COL.bronze; ctx.fillRect(-13, -l.r - 7, 26, 9); ctx.fillRect(-13, l.r - 2, 26, 9);
    text('酒', 0, 1, 26, lit || flashing ? '#ffe9b0' : '#c99a7a');
    ctx.restore();
    // paw print order clue on wall under each lantern
    const orderPos = LANTERN_ORDER.indexOf(i) + 1;
    ctx.beginPath(); ctx.arc(l.x - 48, l.y + 38, 26, 0, 6.29);
    ctx.fillStyle = S.stage >= 3 ? '#4a3016' : 'rgba(51,34,15,0.8)'; ctx.fill();
    ctx.strokeStyle = S.stage >= 3 ? COL.bronzeLight : COL.dim; ctx.lineWidth = 2; ctx.stroke();
    paw(l.x - 59, l.y + 38, 9, COL.pink, S.stage >= 3 ? 1 : 0.5);
    text(String(orderPos), l.x - 38, l.y + 39, 26, S.stage >= 3 ? COL.bronzeLight : COL.dim);
    if (hintActive('lantern', now) && i === LANTERN_ORDER[S.lanternStep]) pulseRing(l.x, l.y, l.r + 8, now);
  }
}

function drawRack(now) {
  rr(rack.x - 14, rack.y - 16, rack.w + 28, rack.h + 34, 12);
  ctx.fillStyle = COL.woodDark; ctx.fill(); ctx.strokeStyle = COL.wood; ctx.lineWidth = 4; ctx.stroke();
  text('酒架', rack.x + rack.w / 2, rack.y - 34, 22, COL.cream);
  for (let row = 0; row < 3; row++) {
    ctx.fillStyle = COL.wood;
    ctx.fillRect(rack.x + 8, rack.y + 118 + row * 108, rack.w - 16, 10);
  }
  const tones = ['#4a2c14', '#5c3418', '#3c2410', '#66401c'];
  for (let i = 0; i < 12; i++) {
    const b = bottleAt(i);
    const wob = S.wobble[i] && now - S.wobble[i] < 450 ? Math.sin((now - S.wobble[i]) / 45) * 4 : 0;
    const isKey = i === KEY_BOTTLE;
    const glowOn = S.stage === 1 && isKey && (S.bottleClicks >= 1 || hintActive('bottle', now));
    ctx.save(); ctx.translate(b.x + b.w / 2 + wob, b.y + b.h); ctx.rotate(wob * 0.004);
    if (glowOn) {
      const gg = ctx.createRadialGradient(0, -46, 4, 0, -46, 66);
      gg.addColorStop(0, 'rgba(255,205,90,' + (0.55 + Math.sin(now / 240) * 0.2) + ')');
      gg.addColorStop(1, 'rgba(255,205,90,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, -46, 66, 0, 6.29); ctx.fill();
    }
    if (!(isKey && S.foundKey)) {
      // bottle body
      ctx.fillStyle = tones[i % 4];
      rr(-24, -78, 48, 78, 10); ctx.fill();
      ctx.fillRect(-9, -96, 18, 24);
      ctx.fillStyle = COL.bronze; ctx.fillRect(-10, -100, 20, 8);
      ctx.fillStyle = 'rgba(255,240,200,0.20)'; ctx.fillRect(-18, -72, 8, 62);
      // paper label
      ctx.fillStyle = LABELS[i % 3].tone; rr(-18, -58, 36, 40, 3); ctx.fill();
      text(['雪', '櫻', '海', '月'][i % 4], 0, -38, 20, COL.ink);
    } else {
      // empty slot with paw print where the key was
      paw(0, -44, 20, COL.pink, 0.9);
    }
    ctx.restore();
    if (glowOn) pulseRing(b.x + b.w / 2, b.y + 46, 40, now);
  }
  // claw clue near rack
  paw(rack.x + 30, rack.y + rack.h + 42, 13, COL.pink, 0.85);
  paw(rack.x + 76, rack.y + rack.h + 50, 11, COL.pink, 0.6);
  paw(rack.x + 118, rack.y + rack.h + 42, 9, COL.pink, 0.4);
}

function drawLabelsAndKeypad(now) {
  text('標籤密碼', 662, 186, 22, COL.cream);
  for (let i = 0; i < 3; i++) {
    const l = labelAt(i);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
    rr(l.x, l.y, l.w, l.h, 8); ctx.fillStyle = LABELS[i].tone; ctx.fill();
    ctx.restore();
    ctx.strokeStyle = COL.bronze; ctx.lineWidth = 3; rr(l.x, l.y, l.w, l.h, 8); ctx.stroke();
    ctx.fillStyle = COL.red; ctx.beginPath(); ctx.arc(l.x + l.w / 2, l.y + 26, 15, 0, 6.29); ctx.fill();
    text('酒', l.x + l.w / 2, l.y + 27, 16, COL.ivory);
    text(LABELS[i].name, l.x + l.w / 2, l.y + 62, 30, COL.ink);
    text(LABELS[i].sub, l.x + l.w / 2, l.y + 88, 14, '#6a543a', 'center', '400');
    // the clue number, hidden in plain sight
    text(String(LABELS[i].num), l.x + l.w / 2, l.y + 124, 56, COL.red);
    if (i < 2) text('›', l.x + l.w + 7, l.y + 124, 42, COL.bronzeLight);
    if (hintActive('labels', now)) pulseRing(l.x + l.w / 2, l.y + 124, 26, now);
  }
  // keypad panel
  const shake = S.codeShake && now - S.codeShake < 420 ? Math.sin((now - S.codeShake) / 34) * 6 : 0;
  ctx.save(); ctx.translate(shake, 0);
  rr(keypad.x, keypad.y, keypad.w, keypad.h, 14);
  ctx.fillStyle = '#241708'; ctx.fill(); ctx.strokeStyle = COL.bronze; ctx.lineWidth = 3; ctx.stroke();
  // display
  rr(keypad.x + 14, keypad.y + 10, keypad.w - 28, 34, 8);
  ctx.fillStyle = S.codeDone ? '#6a4a16' : '#120b05'; ctx.fill();
  const shown = S.codeDone ? CODE.join(' ') + ' 開鎖' : (S.codeEntry.join(' ') || '_ _ _');
  text(shown, keypad.x + keypad.w / 2, keypad.y + 28, 24, S.codeDone ? '#ffe9b0' : COL.bronzeLight);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, 'E']) {
    const k = keyAt(n);
    const active = S.stage === 2;
    rr(k.x, k.y, k.w, k.h, 8);
    ctx.fillStyle = n === 'E' ? (active ? COL.red : '#5a3226') : active ? '#4a3016' : '#33220f';
    ctx.fill(); ctx.strokeStyle = active ? COL.bronze : '#5a4630'; ctx.lineWidth = 2; ctx.stroke();
    text(n === 'C' ? '清除' : n === 'E' ? '確認' : String(n), k.x + k.w / 2, k.y + k.h / 2 + 1, 19, active ? COL.ivory : COL.dim);
  }
  ctx.restore();
}

function drawDoor(now) {
  text('酒窖門', door.x + door.w / 2, door.y - 24, 22, COL.cream);
  const open = S.mode === 'win' ? Math.min(1, (now - S.winAt) / 900) : 0;
  // doorway light
  if (open > 0) {
    const gg = ctx.createLinearGradient(door.x, 0, door.x + door.w, 0);
    gg.addColorStop(0, 'rgba(255,214,120,' + 0.95 * open + ')');
    gg.addColorStop(1, 'rgba(255,170,70,' + 0.75 * open + ')');
    ctx.fillStyle = gg; ctx.fillRect(door.x, door.y, door.w, door.h);
    paw(door.x + door.w / 2, door.y + 150, 30, '#8a5a20', open);
    text('走得啦', door.x + door.w / 2, door.y + 230, 30, '#6a3d10');
  }
  const slide = open * (door.w - 18);
  ctx.save(); ctx.translate(-slide, 0);
  rr(door.x, door.y, door.w, door.h, 10);
  ctx.fillStyle = '#4a2e15'; ctx.fill(); ctx.strokeStyle = COL.bronze; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3;
  for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(door.x + i * door.w / 4, door.y + 8); ctx.lineTo(door.x + i * door.w / 4, door.y + door.h - 8); ctx.stroke(); }
  // three lock plates
  const locks = [S.foundKey, S.codeDone, S.mode === 'win'];
  const lockNames = ['鎖匙', '密碼', '燈籠'];
  locks.forEach((done, i) => {
    const ly = door.y + 74 + i * 118;
    rr(door.x + 26, ly - 34, door.w - 52, 68, 10);
    ctx.fillStyle = done ? '#6a4a16' : '#2b1a0c'; ctx.fill();
    ctx.strokeStyle = done ? '#e8bd6a' : COL.bronze; ctx.lineWidth = 3; ctx.stroke();
    text(done ? '開' : '鎖', door.x + door.w / 2, ly - 10, 26, done ? '#ffe9b0' : COL.bronzeLight);
    text(lockNames[i], door.x + door.w / 2, ly + 18, 16, done ? '#ffe9b0' : COL.dim);
  });
  ctx.fillStyle = COL.bronze;
  ctx.beginPath(); ctx.arc(door.x + door.w - 24, door.y + door.h / 2, 11, 0, 6.29); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = COL.wood; ctx.lineWidth = 6; rr(door.x - 4, door.y - 4, door.w + 8, door.h + 8, 12); ctx.stroke();
}

function drawMascots(now) {
  const bob = Math.sin(now / 620) * 4;
  const drawMascot = (img, x, y, w, h) => {
    if (!img.complete || !img.naturalWidth) return;
    ctx.save(); rr(x, y, w, h, 18); ctx.clip();
    ctx.drawImage(img, x, y, w, h); ctx.restore();
    ctx.strokeStyle = 'rgba(201,151,63,0.7)'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
  };
  // mascot speech bubble, always tells the next step
  const speech = S.mode === 'win' ? '走得啦，好叻！' : S.stage === 1 ? '撳酒樽，金光嗰支！' : S.stage === 2 ? '紅色大數字 4 1 9' : '下一盞係 ' + (S.lanternStep + 1) + ' 號爪印';
  rr(806, 296 + bob, 258, 50, 16); ctx.fillStyle = 'rgba(243,233,210,0.96)'; ctx.fill();
  ctx.strokeStyle = COL.bronze; ctx.lineWidth = 2; ctx.stroke();
  text(speech, 935, 322 + bob, 23, COL.ink);
  drawMascot(catImg, 842, 356 + bob, 118, 126);
  drawMascot(sharkImg, 946, 340 - bob, 104, 140);
  // Cava the tabby, peeking from a barrel
  ctx.fillStyle = COL.wood; rr(872, 512, 150, 76, 12); ctx.fill();
  ctx.strokeStyle = COL.woodDark; ctx.lineWidth = 4; rr(872, 512, 150, 76, 12); ctx.stroke();
  ctx.strokeStyle = COL.bronze; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(872, 536); ctx.lineTo(1022, 536); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(872, 564); ctx.lineTo(1022, 564); ctx.stroke();
  text('CAVA', 947, 550, 20, COL.cream);
  // tabby head
  const hx = 947, hy = 492 + Math.sin(now / 480) * 3;
  ctx.fillStyle = '#8a6a4a';
  ctx.beginPath(); ctx.moveTo(hx - 34, hy - 18); ctx.lineTo(hx - 40, hy - 52); ctx.lineTo(hx - 10, hy - 34); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(hx + 34, hy - 18); ctx.lineTo(hx + 40, hy - 52); ctx.lineTo(hx + 10, hy - 34); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(hx, hy, 40, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#5a4028'; ctx.lineWidth = 4;
  for (const dx of [-18, 0, 18]) { ctx.beginPath(); ctx.moveTo(hx + dx, hy - 38); ctx.lineTo(hx + dx, hy - 22); ctx.stroke(); }
  ctx.fillStyle = '#f3e9d2'; ctx.beginPath(); ctx.ellipse(hx, hy + 16, 20, 14, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#241708';
  ctx.beginPath(); ctx.arc(hx - 15, hy - 4, 6, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(hx + 15, hy - 4, 6, 0, 6.29); ctx.fill();
  ctx.fillStyle = COL.pink; ctx.beginPath(); ctx.ellipse(hx, hy + 10, 5, 4, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#241708'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(hx - 6, hy + 16, 6, 0.2, 2.6); ctx.stroke();
  ctx.beginPath(); ctx.arc(hx + 6, hy + 16, 6, 0.5, 2.9); ctx.stroke();
}

function drawHUD(now) {
  rr(0, 0, W, 84, 0); ctx.fillStyle = COL.panel; ctx.fill();
  ctx.fillStyle = COL.bronze; ctx.fillRect(0, 82, W, 2);
  text('Cava 酒窖大逃脫', 24, 30, 27, COL.bronzeLight, 'left');
  text(objective(), 24, 62, 21, COL.ivory, 'left', '700');
  const secs = S.mode === 'win' ? S.elapsed : S.mode === 'play' ? (now - S.startedAt) / 1000 : 0;
  const mm = String(Math.floor(secs / 60)).padStart(2, '0');
  const ss = String(Math.floor(secs % 60)).padStart(2, '0');
  text('時間 ' + mm + ':' + ss, 1010, 30, 22, COL.cream, 'right');
  text('提示 ' + S.hints + ' 次', 1010, 62, 18, COL.dim, 'right', '400');
  // lock pips
  const locks = [S.foundKey, S.codeDone, S.mode === 'win'];
  locks.forEach((done, i) => {
    const x = 1060 + i * 62;
    ctx.beginPath(); ctx.arc(x, 42, 22, 0, 6.29);
    ctx.fillStyle = done ? '#6a4a16' : '#33220f'; ctx.fill();
    ctx.strokeStyle = done ? '#e8bd6a' : COL.bronze; ctx.lineWidth = 3; ctx.stroke();
    text(done ? '開' : String(i + 1), x, 43, 19, done ? '#ffe9b0' : COL.bronzeLight);
  });
  // inventory bar
  rr(24, 620, 700, 52, 12); ctx.fillStyle = COL.panel; ctx.fill();
  ctx.strokeStyle = COL.wood; ctx.lineWidth = 2; ctx.stroke();
  text('物品欄', 44, 647, 19, COL.dim, 'left');
  const items = [
    { label: '銅鎖匙', have: S.foundKey },
    { label: '標籤密碼', have: S.codeDone },
    { label: '燈籠火種 ' + S.lanternLit.length + '/4', have: S.lanternLit.length > 0 },
  ];
  items.forEach((it, i) => {
    const x = 150 + i * 190;
    rr(x, 630, 172, 34, 9);
    ctx.fillStyle = it.have ? '#4a3016' : 'rgba(255,255,255,0.04)'; ctx.fill();
    ctx.strokeStyle = it.have ? COL.bronze : '#4a3820'; ctx.lineWidth = 2; ctx.stroke();
    text((it.have ? '✓ ' : '· ') + it.label, x + 86, 648, 18, it.have ? COL.bronzeLight : COL.dim);
  });
  // hint button
  if (S.mode === 'play') {
    rr(btnHint.x, btnHint.y, btnHint.w, btnHint.h, 14);
    ctx.fillStyle = COL.red; ctx.fill(); ctx.strokeStyle = COL.bronzeLight; ctx.lineWidth = 3; ctx.stroke();
    text('提示 Hint', btnHint.x + btnHint.w / 2, btnHint.y + btnHint.h / 2 + 1, 27, COL.ivory);
  }
  text('P 暫停  M 聲音  R 重開', 760, 647, 16, COL.dim, 'left', '400');
  // message toast
  if (S.message && now < S.messageUntil && S.mode === 'play') {
    const w = Math.min(760, 40 + S.message.length * 21);
    rr(640 - w / 2, 566, w, 40, 12); ctx.fillStyle = 'rgba(23,14,7,0.92)'; ctx.fill();
    ctx.strokeStyle = COL.bronze; ctx.lineWidth = 2; ctx.stroke();
    text(S.message, 640, 587, 20, COL.ivory);
  }
  if (S.paused) {
    ctx.fillStyle = 'rgba(10,6,3,0.72)'; ctx.fillRect(0, 0, W, H);
    text('暫停中', 640, 330, 54, COL.bronzeLight);
    text('撳任何位置繼續', 640, 392, 24, COL.cream, 'center', '400');
  }
}

function drawTitle(now) {
  ctx.fillStyle = 'rgba(12,7,3,0.55)'; ctx.fillRect(0, 84, W, H - 84);
  rr(340, 150, 600, 330, 22); ctx.fillStyle = 'rgba(23,14,7,0.94)'; ctx.fill();
  ctx.strokeStyle = COL.bronze; ctx.lineWidth = 3; ctx.stroke();
  paw(420, 208, 20, COL.pink); paw(860, 208, 20, COL.pink);
  text('Cava 酒窖大逃脫', 640, 214, 52, COL.bronzeLight);
  text('半夜酒窖門鎖死咗，Cava 把出口鎖匙藏起咗', 640, 272, 23, COL.ivory, 'center', '400');
  text('搵鎖匙，睇標籤入密碼，跟爪印點燈籠', 640, 310, 23, COL.cream, 'center', '400');
  text('三把鎖全開先走得，提示隨時㩒，冇死局', 640, 348, 21, COL.dim, 'center', '400');
  text('大約三至四分鐘玩通', 640, 392, 20, COL.dim, 'center', '400');
  rr(btnPlay.x, btnPlay.y, btnPlay.w, btnPlay.h, 18);
  ctx.fillStyle = COL.red; ctx.fill(); ctx.strokeStyle = COL.bronzeLight; ctx.lineWidth = 3; ctx.stroke();
  text('開始逃脫', 640, btnPlay.y + btnPlay.h / 2 + 2, 34, COL.ivory);
}

function score() {
  const base = 12000;
  const timePenalty = Math.floor(S.elapsed) * 12;
  const hintPenalty = S.hints * 150;
  return Math.max(1000, base - timePenalty - hintPenalty);
}
function stars() {
  if (S.elapsed <= 240 && S.hints <= 3) return 3;
  if (S.elapsed <= 480 && S.hints <= 6) return 2;
  return 1;
}
function drawWin(now) {
  for (const c of S.confetti) {
    c.x += c.vx; c.y += c.vy; c.vy += 0.045; c.rot += 0.06;
    if (c.y > 610) { c.y = 610; c.vy = 0; }
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
    ctx.fillStyle = c.tone; ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); ctx.restore();
  }
  if (now - S.winAt < 700) return;
  rr(340, 168, 600, 340, 22); ctx.fillStyle = 'rgba(23,14,7,0.94)'; ctx.fill();
  ctx.strokeStyle = COL.bronze; ctx.lineWidth = 3; ctx.stroke();
  text('逃出成功！', 640, 232, 54, COL.bronzeLight);
  const st = stars();
  text('★'.repeat(st) + '☆'.repeat(3 - st), 640, 296, 46, COL.amber);
  const mm = String(Math.floor(S.elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(S.elapsed % 60)).padStart(2, '0');
  text('時間 ' + mm + ':' + ss + '    提示 ' + S.hints + ' 次', 640, 356, 26, COL.ivory);
  text('分數 ' + score(), 640, 402, 30, COL.bronzeLight);
  text('Cava 喺酒桶度笑緊，話下次再玩', 640, 452, 21, COL.dim, 'center', '400');
  rr(btnAgain.x, btnAgain.y, btnAgain.w, btnAgain.h, 16);
  ctx.fillStyle = COL.red; ctx.fill(); ctx.strokeStyle = COL.bronzeLight; ctx.lineWidth = 3; ctx.stroke();
  text('再玩一次', 640, btnAgain.y + btnAgain.h / 2 + 2, 30, COL.ivory);
}

function draw(now) {
  drawRoom(now);
  drawLanterns(now);
  drawRack(now);
  drawLabelsAndKeypad(now);
  drawDoor(now);
  drawMascots(now);
  drawHUD(now);
  if (S.mode === 'title') drawTitle(now);
  if (S.mode === 'win') drawWin(now);
}

// ---------- input ----------
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  const cx = (e.touches ? e.touches[0].clientX : e.clientX);
  const cy = (e.touches ? e.touches[0].clientY : e.clientY);
  return { x: (cx - r.left) / r.width * W, y: (cy - r.top) / r.height * H };
}
canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); handleClick(toGame(e)); });
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'p' && S.mode === 'play') S.paused = !S.paused;
  else if (k === 'm') { S.sound = !S.sound; say(S.sound ? '聲音開' : '聲音關'); }
  else if (k === 'r') startGame();
  else if (k === 'h') useHint();
  else if (k === 'enter' && S.mode !== 'play') startGame();
  else if (/^[0-9]$/.test(k)) pressKey(Number(k));
  else if (k === 'backspace') pressKey('C');
  S.lastActionAt = performance.now();
});

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function frame(now) {
  if (!S.paused) draw(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- staged shots and autotest ----------
function stageShot(name) {
  startGame();
  S.startedAt = performance.now() - 65000;
  if (name === 'start') { /* room with objective, stage 1 */ }
  if (name === 'keypad') {
    clickBottle(0); clickBottle(KEY_BOTTLE); pressKey(4); pressKey(1);
    S.message = ''; S.messageUntil = 0;
  }
  if (name === 'lantern') {
    clickBottle(KEY_BOTTLE); pressKey(4); pressKey(1); pressKey(9);
    clickLantern(LANTERN_ORDER[0]); clickLantern(LANTERN_ORDER[1]);
    S.replayAt = performance.now() - 1300;
    S.message = ''; S.messageUntil = 0;
  }
  if (name === 'win') {
    clickBottle(KEY_BOTTLE); pressKey(4); pressKey(1); pressKey(9);
    for (const i of LANTERN_ORDER) clickLantern(i);
    S.elapsed = 142; S.hints = 1; S.winAt = performance.now() - 1500;
  }
  S.lastActionAt = performance.now();
}
if (SHOT) {
  const go = () => stageShot(SHOT);
  if (catImg.complete && sharkImg.complete) go();
  else { catImg.onload = sharkImg.onload = go; setTimeout(go, 900); }
}
if (AUTOTEST) {
  const run = () => {
    const log = [];
    startGame();
    // wrong bottles then hint then key
    clickBottle(0); clickBottle(1); clickBottle(2);
    log.push('glowAfter3=' + (S.bottleClicks >= 3));
    useHint(); log.push('hints=' + S.hints);
    clickBottle(KEY_BOTTLE);
    log.push('stageAfterKey=' + S.stage + ' foundKey=' + S.foundKey);
    // wrong code then right code via keypad
    pressKey(1); pressKey(2); pressKey(3);
    log.push('wrongCodeStage=' + S.stage + ' entryCleared=' + (S.codeEntry.length === 0));
    pressKey(4); pressKey(1); pressKey(9);
    log.push('stageAfterCode=' + S.stage + ' codeDone=' + S.codeDone);
    // wrong lantern resets, then correct order wins
    clickLantern(0);
    log.push('wrongLanternReset=' + (S.lanternStep === 0));
    for (const i of LANTERN_ORDER) clickLantern(i);
    log.push('mode=' + S.mode + ' stage=' + S.stage + ' lit=' + S.lanternLit.length);
    log.push('score=' + score() + ' stars=' + stars());
    const pass = S.mode === 'win' && S.foundKey && S.codeDone && S.lanternLit.length === 4;
    console.log('AUTOTEST ' + (pass ? 'PASS' : 'FAIL') + ' ' + log.join(' '));
    document.title = 'AUTOTEST ' + (pass ? 'PASS' : 'FAIL');
  };
  setTimeout(run, 350);
}
