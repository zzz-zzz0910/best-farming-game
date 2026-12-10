// Harvest Before the Storm — 暴雨前的丰收
// One rule: 180 seconds, 12 plots, 3 crops. Plant, grow, harvest —
// everything you pick before the storm hits is yours. Score = harvest value.
//
// Controls: WASD / arrows to walk. Click a plot to walk there and work it.
// 1 / 2 / 3 or click a seed card to pick a seed. Space works the nearest plot.
// R restarts. Click the title to start.
//
// Demo shots for screenshots: ?shot=cover | play | end | title (&seed=N).

'use strict';

const W = 960;
const H = 640;
const SEASON_SECONDS = 180;
const START_COINS = 20;

// 3 crops: fast + cheap vs slow + rich is the whole decision.
// Wheat for the last minute, melon for the first minute.
const CROPS = {
  wheat:   { name: '小麦', en: 'Wheat',   cost: 1, grow: 12, value: 5,  key: '1', color: '#e8b93c', leaf: '#7fae3f', soil: '#8a5a2b' },
  pumpkin: { name: '南瓜', en: 'Pumpkin', cost: 3, grow: 25, value: 12, key: '2', color: '#e8801e', leaf: '#4d8a2f', soil: '#8a5a2b' },
  melon:   { name: '金瓜', en: 'Gold Melon', cost: 6, grow: 45, value: 25, key: '3', color: '#f2d13c', leaf: '#3f7d33', soil: '#8a5a2b' },
};
const CROP_KEYS = ['wheat', 'pumpkin', 'melon'];

// Field: 4 columns x 3 rows = 12 plots.
const PLOT_W = 160;
const PLOT_H = 118;
const PLOT_GAP_X = 20;
const PLOT_GAP_Y = 16;
const FIELD_X0 = 130;
const FIELD_Y0 = 92;
const PLOTS = [];
for (let r = 0; r < 3; r++) {
  for (let c = 0; c < 4; c++) {
    PLOTS.push({
      x: FIELD_X0 + c * (PLOT_W + PLOT_GAP_X),
      y: FIELD_Y0 + r * (PLOT_H + PLOT_GAP_Y),
      cx: FIELD_X0 + c * (PLOT_W + PLOT_GAP_X) + PLOT_W / 2,
      cy: FIELD_Y0 + r * (PLOT_H + PLOT_GAP_Y) + PLOT_H / 2,
      crop: null, t: 0,
    });
  }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const params = new URLSearchParams(location.search);
const shot = params.get('shot') || '';
const seed = Number(params.get('seed') || '7');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const state = {
  screen: 'title', // title | playing | over
  timeLeft: SEASON_SECONDS,
  coins: START_COINS,
  selected: 'wheat',
  harvested: { wheat: 0, pumpkin: 0, melon: 0 },
  harvestValue: 0,
  farmer: { x: W / 2, y: 560, tx: null, ty: null, dir: 1, walk: 0, moving: false },
  particles: [],
  rain: [],
  msg: '',
  msgT: 0,
  elapsed: 0,
  demo: shot !== '',
};

const keys = {};
let mouse = { x: 0, y: 0 };

// ---- audio: tiny synth blips, no assets -----------------------------------
let audioCtx = null;
function beep(freq, dur, type, vol, when) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t0 = audioCtx.currentTime + (when || 0);
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(vol || 0.12, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  } catch (e) { /* headless or no audio: stay silent */ }
}
function sfxPlant() { beep(300, 0.12, 'triangle', 0.14); beep(420, 0.1, 'triangle', 0.1, 0.06); }
function sfxHarvest() { beep(523, 0.1, 'sine', 0.14); beep(659, 0.1, 'sine', 0.14, 0.07); beep(784, 0.16, 'sine', 0.14, 0.14); }
function sfxError() { beep(140, 0.18, 'square', 0.07); }
function sfxStorm() { beep(90, 0.7, 'sawtooth', 0.1); beep(60, 0.9, 'sawtooth', 0.08, 0.2); }

// ---- game logic ------------------------------------------------------------
function reset() {
  state.screen = 'playing';
  state.timeLeft = SEASON_SECONDS;
  state.coins = START_COINS;
  state.selected = 'wheat';
  state.harvested = { wheat: 0, pumpkin: 0, melon: 0 };
  state.harvestValue = 0;
  state.farmer = { x: W / 2, y: 560, tx: null, ty: null, dir: 1, walk: 0, moving: false };
  state.particles = [];
  state.rain = [];
  state.msg = '';
  state.msgT = 0;
  state.elapsed = 0;
  for (const p of PLOTS) { p.crop = null; p.t = 0; }
}

function plotAt(px, py) {
  for (const p of PLOTS) {
    if (px >= p.x && px <= p.x + PLOT_W && py >= p.y && py <= p.y + PLOT_H) return p;
  }
  return null;
}

function nearestPlot() {
  const f = state.farmer;
  let best = null; let bd = 1e9;
  for (const p of PLOTS) {
    const d = Math.hypot(p.cx - f.x, p.cy - f.y);
    if (d < bd) { bd = d; best = p; }
  }
  return bd < 130 ? best : null;
}

function growthOf(p) {
  if (!p.crop) return 0;
  return Math.min(1, p.t / CROPS[p.crop].grow);
}

function isRipe(p) { return p.crop !== null && growthOf(p) >= 1; }

function workPlot(p) {
  if (state.screen !== 'playing') return;
  const f = state.farmer;
  if (Math.hypot(p.cx - f.x, p.cy - f.y) > 130) return;
  if (!p.crop) {
    const c = CROPS[state.selected];
    if (state.coins < c.cost) {
      state.msg = '金币不够！先收成熟的作物';
      state.msgT = 1.6;
      sfxError();
      return;
    }
    state.coins -= c.cost;
    p.crop = state.selected;
    p.t = 0;
    burst(p.cx, p.cy - 10, '#8a5a2b', 8);
    sfxPlant();
  } else if (isRipe(p)) {
    const c = CROPS[p.crop];
    state.coins += c.value;
    state.harvested[p.crop]++;
    state.harvestValue += c.value;
    burst(p.cx, p.cy - 20, c.color, 16);
    state.msg = '+' + c.value + ' ' + c.name;
    state.msgT = 1.0;
    p.crop = null; p.t = 0;
    sfxHarvest();
  } else {
    const left = Math.ceil(CROPS[p.crop].grow - p.t);
    state.msg = CROPS[p.crop].name + '还要 ' + left + ' 秒';
    state.msgT = 1.2;
  }
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 30 + Math.random() * 70;
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.7, color });
  }
}

function update(dt) {
  state.elapsed += dt;
  if (state.screen === 'playing' && !state.demo) {
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.screen = 'over';
      sfxStorm();
      for (let i = 0; i < 90; i++) {
        state.rain.push({ x: Math.random() * W, y: Math.random() * -H, v: 420 + Math.random() * 260 });
      }
    }
    for (const p of PLOTS) if (p.crop) p.t += dt;
  }
  if (state.msgT > 0) state.msgT -= dt;

  // farmer movement: keyboard first, then click-to-walk target
  const f = state.farmer;
  let mx = 0; let my = 0;
  if (keys['arrowleft'] || keys['a']) mx -= 1;
  if (keys['arrowright'] || keys['d']) mx += 1;
  if (keys['arrowup'] || keys['w']) my -= 1;
  if (keys['arrowdown'] || keys['s']) my += 1;
  if (mx || my) {
    f.tx = null; f.ty = null;
    const len = Math.hypot(mx, my);
    f.x += (mx / len) * 260 * dt;
    f.y += (my / len) * 260 * dt;
    f.dir = mx < 0 ? -1 : (mx > 0 ? 1 : f.dir);
    f.moving = true;
    f.walk += dt * 10;
  } else if (f.tx !== null) {
    const dx = f.tx - f.x; const dy = f.ty - f.y;
    const d = Math.hypot(dx, dy);
    if (d < 8) {
      f.tx = null; f.ty = null;
      f.moving = false;
      const p = nearestPlot();
      if (p) workPlot(p);
    } else {
      f.x += (dx / d) * 260 * dt;
      f.y += (dy / d) * 260 * dt;
      f.dir = dx < 0 ? -1 : 1;
      f.moving = true;
      f.walk += dt * 10;
    }
  } else {
    f.moving = false;
  }
  f.x = Math.max(30, Math.min(W - 30, f.x));
  f.y = Math.max(96, Math.min(560, f.y));

  for (const pt of state.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 160 * dt; pt.life -= dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  for (const r of state.rain) {
    r.y += r.v * dt; r.x -= 60 * dt;
    if (r.y > H) { r.y = -10; r.x = Math.random() * (W + 100); }
  }
}

// ---- drawing ---------------------------------------------------------------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSky() {
  const storm = 1 - state.timeLeft / SEASON_SECONDS;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  const top = [135, 206, 235];
  const bot = [214, 234, 248];
  const dark = storm * 0.55;
  g.addColorStop(0, `rgb(${top[0] * (1 - dark) + 40 * dark | 0},${top[1] * (1 - dark) + 45 * dark | 0},${top[2] * (1 - dark) + 70 * dark | 0})`);
  g.addColorStop(1, `rgb(${bot[0] * (1 - dark) + 60 * dark | 0},${bot[1] * (1 - dark) + 65 * dark | 0},${bot[2] * (1 - dark) + 90 * dark | 0})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // storm clouds creep in from the top as the timer runs down
  const clouds = 2 + Math.floor(storm * 5);
  for (let i = 0; i < clouds; i++) {
    const cx = ((i * 317 + state.elapsed * (6 + i * 3)) % (W + 320)) - 160;
    const cy = 18 + (i % 3) * 26 + storm * 30;
    ctx.fillStyle = `rgba(52,58,74,${0.55 + storm * 0.35})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 110, 30, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 60, cy + 8, 80, 24, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 60, cy + 10, 70, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // distant hills
  ctx.fillStyle = '#8fb573';
  ctx.beginPath();
  ctx.moveTo(0, 500); ctx.quadraticCurveTo(240, 430, 480, 492);
  ctx.quadraticCurveTo(720, 440, 960, 496); ctx.lineTo(960, 640); ctx.lineTo(0, 640);
  ctx.closePath(); ctx.fill();
}

function drawPlot(p) {
  const g = growthOf(p);
  // tilled soil
  ctx.fillStyle = '#7c4f22';
  roundRect(p.x, p.y, PLOT_W, PLOT_H, 10);
  ctx.fill();
  ctx.fillStyle = '#8f6234';
  roundRect(p.x + 6, p.y + 6, PLOT_W - 12, PLOT_H - 12, 8);
  ctx.fill();
  // furrows
  ctx.strokeStyle = 'rgba(60,35,10,0.55)';
  ctx.lineWidth = 3;
  for (let i = 1; i <= 3; i++) {
    const y = p.y + (PLOT_H / 4) * i;
    ctx.beginPath(); ctx.moveTo(p.x + 10, y); ctx.lineTo(p.x + PLOT_W - 10, y); ctx.stroke();
  }
  if (!p.crop) {
    // empty plot hint
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('点我种' + CROPS[state.selected].name, p.cx, p.cy + 5);
    return;
  }
  const c = CROPS[p.crop];
  const cx = p.cx; const cy = p.cy + 14;
  if (g < 0.4) {
    // sprout: two small leaves
    ctx.strokeStyle = c.leaf; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy + 8); ctx.quadraticCurveTo(cx - 12, cy - 6, cx - 16, cy - 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy + 8); ctx.quadraticCurveTo(cx + 12, cy - 6, cx + 16, cy - 16); ctx.stroke();
  } else if (g < 1) {
    // growing: tall plant, fruit forming
    const h = 34 + g * 22;
    ctx.strokeStyle = c.leaf; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy + 10); ctx.lineTo(cx, cy + 10 - h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - h * 0.4); ctx.quadraticCurveTo(cx - 18, cy - h * 0.7, cx - 24, cy - h * 0.9); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - h * 0.4); ctx.quadraticCurveTo(cx + 18, cy - h * 0.7, cx + 24, cy - h * 0.9); ctx.stroke();
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.arc(cx, cy - h - 4, 9 + g * 6, 0, Math.PI * 2); ctx.fill();
  } else {
    // ripe: big fruit + glow pulse, ready to harvest
    const pulse = 1 + Math.sin(state.elapsed * 5) * 0.06;
    ctx.fillStyle = 'rgba(255,215,64,0.35)';
    ctx.beginPath(); ctx.ellipse(cx, cy - 6, 46 * pulse, 34 * pulse, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.color;
    if (p.crop === 'wheat') {
      // golden wheat sheaf
      ctx.strokeStyle = '#d9a521'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(cx + i * 9, cy + 14);
        ctx.quadraticCurveTo(cx + i * 12, cy - 14, cx + i * 7, cy - 34); ctx.stroke();
      }
      ctx.fillStyle = '#f2c14e';
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.ellipse(cx + i * 9, cy - 34, 5, 8, i * 0.25, 0, Math.PI * 2); ctx.fill(); }
    } else if (p.crop === 'pumpkin') {
      ctx.beginPath(); ctx.ellipse(cx, cy - 4, 30, 24, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(cx - 10, cy - 4, 8, 22, 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + 10, cy - 4, 8, 22, -0.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3f7d33'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(cx, cy - 26); ctx.quadraticCurveTo(cx + 4, cy - 36, cx + 12, cy - 38); ctx.stroke();
    } else {
      // gold melon with stripes
      ctx.beginPath(); ctx.ellipse(cx, cy - 4, 32, 24, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 4;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.ellipse(cx + i * 12, cy - 4, 6, 22, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath(); ctx.arc(cx - 8, cy - 12, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('熟了！点我收', cx, p.y + PLOT_H - 10);
  }
}

function drawFarmer() {
  const f = state.farmer;
  const bob = f.moving ? Math.sin(f.walk) * 3 : 0;
  const x = f.x; const y = f.y + bob * 0.3;
  ctx.save();
  ctx.translate(x, y);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(0, 16, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
  // hoe (tool in hand)
  ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(10 * f.dir, -2); ctx.lineTo(26 * f.dir, -26); ctx.stroke();
  ctx.strokeStyle = '#9aa3ad'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(26 * f.dir, -26); ctx.lineTo(34 * f.dir, -20); ctx.stroke();
  // body: blue overalls
  ctx.fillStyle = '#3a6fd8';
  roundRect(-11, -4, 22, 20, 6); ctx.fill();
  // head
  ctx.fillStyle = '#f2c89b';
  ctx.beginPath(); ctx.arc(0, -12, 11, 0, Math.PI * 2); ctx.fill();
  // straw hat
  ctx.fillStyle = '#e8c33c';
  ctx.beginPath(); ctx.ellipse(0, -18, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -19, 9, Math.PI, 0); ctx.fill();
  ctx.restore();
}

function fmtTime(s) {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
}

function drawHUD() {
  // top bar
  ctx.fillStyle = 'rgba(20,28,44,0.82)';
  roundRect(10, 8, W - 20, 60, 12); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('暴雨前的丰收', 24, 34);
  ctx.font = '14px sans-serif'; ctx.fillStyle = '#cfe3ff';
  ctx.fillText('第 1 季 · 180 秒一季', 24, 56);
  // countdown, the heart of the game
  const urgent = state.timeLeft <= 30 && state.screen === 'playing';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillStyle = urgent ? (Math.sin(state.elapsed * 8) > 0 ? '#ff5a4e' : '#ffd23c') : '#fff';
  ctx.fillText('⛈ ' + fmtTime(Math.max(0, state.timeLeft)), W / 2, 44);
  ctx.font = '13px sans-serif'; ctx.fillStyle = '#cfe3ff';
  ctx.fillText(urgent ? '暴雨马上到！快收！' : '暴雨倒计时', W / 2, 62);
  // coins + harvest
  ctx.textAlign = 'right';
  ctx.font = 'bold 20px sans-serif'; ctx.fillStyle = '#ffd23c';
  ctx.fillText('🪙 ' + state.coins, W - 24, 34);
  ctx.font = '14px sans-serif'; ctx.fillStyle = '#cfe3ff';
  ctx.fillText('已收 ' + (state.harvested.wheat + state.harvested.pumpkin + state.harvested.melon) + ' 个 · 丰收值 ' + state.harvestValue, W - 24, 56);

  // bottom bar: seed palette + harvest tally
  ctx.fillStyle = 'rgba(20,28,44,0.82)';
  roundRect(10, 500, W - 20, 130, 12); ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText('种子（点卡片或按 1 / 2 / 3 选种）', 26, 526);
  CROP_KEYS.forEach((key, i) => {
    const c = CROPS[key];
    const x = 26 + i * 220; const y = 536; const w = 204; const h = 80;
    const sel = state.selected === key;
    ctx.fillStyle = sel ? '#ffd23c' : 'rgba(255,255,255,0.12)';
    roundRect(x, y, w, h, 10); ctx.fill();
    if (sel) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; roundRect(x, y, w, h, 10); ctx.stroke(); }
    ctx.fillStyle = sel ? '#1a2233' : '#fff';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(c.key + ' · ' + c.name + ' ' + c.en, x + 12, y + 26);
    ctx.font = '14px sans-serif';
    ctx.fillText('种 ' + c.cost + ' 金币 · ' + c.grow + ' 秒熟', x + 12, y + 50);
    ctx.fillText('收 ' + c.value + ' 金币 · 已收 ' + state.harvested[key] + ' 个', x + 12, y + 70);
  });
  ctx.textAlign = 'right';
  ctx.font = '14px sans-serif'; ctx.fillStyle = '#cfe3ff';
  ctx.fillText('WASD / 方向键走路 · 点地块走过去干活 · 空格干最近的地块 · R 重开', W - 26, 526);
  ctx.fillStyle = '#ffd23c'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('小麦抢末尾，金瓜趁开头 —— 180 秒，收多少算多少！', W / 2, 628);
  ctx.textAlign = 'left';

  // transient message
  if (state.msgT > 0) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillStyle = 'rgba(20,28,44,0.85)';
    const tw = ctx.measureText(state.msg).width + 36;
    roundRect(W / 2 - tw / 2, 84, tw, 40, 10); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(state.msg, W / 2, 112);
  }
}

function drawTitle() {
  ctx.fillStyle = 'rgba(10,16,30,0.62)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23c';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText('暴雨前的丰收', W / 2, 220);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('180 秒 · 12 块地 · 3 种作物 · 1 场暴雨', W / 2, 272);
  ctx.font = '19px sans-serif'; ctx.fillStyle = '#dfe9ff';
  ctx.fillText('种下去，长起来，暴雨来之前全部收走——收多少，算多少。', W / 2, 312);
  ctx.fillText('小麦 12 秒熟赚 5 金币 · 南瓜 25 秒赚 12 · 金瓜 45 秒赚 25', W / 2, 344);
  ctx.fillStyle = '#ffd23c';
  ctx.font = 'bold 26px sans-serif';
  const pulse = 0.7 + Math.sin(state.elapsed * 4) * 0.3;
  ctx.globalAlpha = pulse;
  ctx.fillText('点击开始', W / 2, 420);
  ctx.globalAlpha = 1;
  ctx.font = '15px sans-serif'; ctx.fillStyle = '#cfe3ff';
  ctx.fillText('WASD / 方向键走路 · 点地块干活 · 1 / 2 / 3 选种子 · 空格干活 · R 重开', W / 2, 460);
}

function drawOver() {
  // rain
  ctx.strokeStyle = 'rgba(174,194,224,0.7)';
  ctx.lineWidth = 2;
  for (const r of state.rain) {
    ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - 8, r.y + 18); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(10,16,30,0.66)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8fb8ff';
  ctx.font = 'bold 50px sans-serif';
  ctx.fillText('暴雨来了！', W / 2, 190);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('本季丰收值：' + state.harvestValue, W / 2, 250);
  ctx.font = '20px sans-serif'; ctx.fillStyle = '#dfe9ff';
  const total = state.harvested.wheat + state.harvested.pumpkin + state.harvested.melon;
  ctx.fillText('共收 ' + total + ' 个作物 · 小麦 ' + state.harvested.wheat + ' · 南瓜 ' + state.harvested.pumpkin + ' · 金瓜 ' + state.harvested.melon, W / 2, 296);
  ctx.fillText('手里还剩 ' + state.coins + ' 金币（没种出去的，就亏了）', W / 2, 330);
  ctx.fillStyle = '#ffd23c';
  ctx.font = 'bold 24px sans-serif';
  const pulse = 0.7 + Math.sin(state.elapsed * 4) * 0.3;
  ctx.globalAlpha = pulse;
  ctx.fillText('按 R 再来一季', W / 2, 400);
  ctx.globalAlpha = 1;
}

function render() {
  ctx.clearRect(0, 0, W, H);
  drawSky();
  for (const p of PLOTS) drawPlot(p);
  drawFarmer();
  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / 0.7);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawHUD();
  if (state.screen === 'title') drawTitle();
  if (state.screen === 'over') drawOver();
}

// ---- demo states for screenshots -------------------------------------------
function applyShot() {
  const rnd = mulberry32(seed);
  if (shot === 'title') {
    state.screen = 'title';
    return;
  }
  if (shot === 'cover') {
    // mid-season, 95s left: a field that shows every stage at once
    state.screen = 'playing';
    state.timeLeft = 95;
    state.coins = 34;
    state.harvested = { wheat: 4, pumpkin: 2, melon: 1 };
    state.harvestValue = 67;
    state.selected = 'pumpkin';
    const plan = ['wheat', 'pumpkin', 'melon', null, 'pumpkin', 'wheat', null, 'melon', 'wheat', 'pumpkin', null, 'wheat'];
    const ages = [12, 25, 45, 0, 25, 12, 0, 45, 12, 25, 0, 12];
    PLOTS.forEach((p, i) => {
      p.crop = plan[i];
      p.t = p.crop ? ages[i] * (0.55 + rnd() * 0.45) : 0;
      if (i === 1 || i === 7) p.t = ages[i]; // two ripe ones, ready to harvest
    });
    state.farmer.x = PLOTS[1].cx + 40; state.farmer.y = PLOTS[1].cy + 30;
    return;
  }
  if (shot === 'play') {
    // late season, 32s left: storm closing in, field full of ripe crops
    state.screen = 'playing';
    state.timeLeft = 32;
    state.coins = 58;
    state.harvested = { wheat: 11, pumpkin: 6, melon: 3 };
    state.harvestValue = 187;
    state.selected = 'wheat';
    const plan = ['wheat', 'pumpkin', 'melon', 'wheat', 'pumpkin', 'wheat', 'melon', 'pumpkin', 'wheat', 'melon', 'pumpkin', 'wheat'];
    PLOTS.forEach((p, i) => {
      p.crop = plan[i];
      const grow = CROPS[p.crop].grow;
      p.t = grow * (i % 3 === 0 ? 1 : 0.6 + rnd() * 0.35);
    });
    state.farmer.x = PLOTS[4].cx + 30; state.farmer.y = PLOTS[4].cy + 34;
    state.msg = '+12 南瓜';
    state.msgT = 99;
    return;
  }
  if (shot === 'end') {
    state.screen = 'over';
    state.timeLeft = 0;
    state.coins = 41;
    state.harvested = { wheat: 14, pumpkin: 8, melon: 4 };
    state.harvestValue = 262;
    const plan = ['wheat', 'pumpkin', 'melon', 'wheat', null, 'wheat', 'melon', null, 'wheat', 'pumpkin', null, 'melon'];
    PLOTS.forEach((p, i) => { p.crop = plan[i]; p.t = p.crop ? CROPS[p.crop].grow : 0; });
    for (let i = 0; i < 90; i++) {
      state.rain.push({ x: Math.random() * W, y: Math.random() * H, v: 420 + Math.random() * 260 });
    }
    return;
  }
}

// ---- input ------------------------------------------------------------------
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}

canvas.addEventListener('click', (e) => {
  const p = canvasPos(e);
  if (state.screen === 'title') { reset(); return; }
  if (state.screen === 'over') { reset(); return; }
  // seed cards
  if (p.y >= 536 && p.y <= 616) {
    for (let i = 0; i < 3; i++) {
      const x = 26 + i * 220;
      if (p.x >= x && p.x <= x + 204) { state.selected = CROP_KEYS[i]; return; }
    }
  }
  const plot = plotAt(p.x, p.y);
  if (plot) {
    state.farmer.tx = plot.cx;
    state.farmer.ty = plot.cy + 34;
    return;
  }
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys[k] = true;
  if (k === '1') state.selected = 'wheat';
  if (k === '2') state.selected = 'pumpkin';
  if (k === '3') state.selected = 'melon';
  if (k === ' ') {
    if (state.screen === 'playing') { const p = nearestPlot(); if (p) workPlot(p); }
  }
  if (k === 'enter') {
    if (state.screen === 'title' || state.screen === 'over') reset();
  }
  if (k === 'r') reset();
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

// ---- boot -------------------------------------------------------------------
// Debug hook for play-testing (read-only state): window.__farm
window.__farm = state;

if (state.demo) {
  applyShot();
  render();
  // keep a light loop so pulses/rain animate, but demo state never advances
  let last = performance.now();
  function demoLoop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    state.elapsed += dt;
    for (const pt of state.particles) { pt.life -= dt; }
    state.particles = state.particles.filter((pt) => pt.life > 0);
    for (const r of state.rain) { r.y += r.v * dt; r.x -= 60 * dt; if (r.y > H) { r.y = -10; r.x = Math.random() * (W + 100); } }
    render();
    requestAnimationFrame(demoLoop);
  }
  requestAnimationFrame(demoLoop);
} else {
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
