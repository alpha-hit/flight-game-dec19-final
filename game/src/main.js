'use strict';
/* RIVERPOST 12 — 12 parcels, 90 seconds, 3 airstrips.
   A bright daytime courier flight: thread 12 glowing delivery rings strung
   along the winding Larkspur River, over patchwork fields to the coast,
   then put the little red post-plane down on the final grass airstrip
   before the clock and the fuel gauge run out.
   Chase view, keyboard + mouse, fully offline, no libraries. */

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
let W = 1280, H = 800, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize); resize();

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function angWrap(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
// Deterministic scatter so every pilot flies over the same valley.
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

/* ---------- the valley ---------- */
// The river bends west of the route; the sea lies east. Fields fill between.
function riverX(z) { return -620 + Math.sin(z / 760) * 380 + Math.sin(z / 290) * 90; }
const COAST_X = 1500;

const DIFFS = [
  { name: 'EASY',   time: 125, ringR: 52, wind: 0,   fuel: 100 },
  { name: 'NORMAL', time: 90,  ringR: 42, wind: 2.5, fuel: 100 },
  { name: 'HARD',   time: 75,  ringR: 34, wind: 6,   fuel: 88 },
];

// 12 delivery rings: a gentle S-curve north, climbing and dipping.
const RINGS = [];
for (let i = 0; i < 12; i++) {
  const z = 520 + i * 460;
  RINGS.push({
    x: Math.sin(i * 0.85) * 430 + (i % 3 - 1) * 120,
    y: 118 + Math.sin(i * 1.15) * 46 + (i === 11 ? 30 : 0),
    z, done: false,
  });
}
// Three grass airstrips: home, halfway, and the finish beyond ring 12.
const STRIPS = [
  { x: 0,    z: -260,  len: 560, wid: 64, name: 'HOME FIELD' },
  { x: -330, z: 3050,  len: 520, wid: 60, name: 'MILL FLAT' },
  { x: RINGS[11].x, z: RINGS[11].z + 780, len: 640, wid: 70, name: 'COASTAL POST' },
];
const VILLAGES = ['Larkspur', 'Mill Flat', 'Heron Ford', 'Saltmarsh', 'Coastal Post'];

// Trees, houses, hay bales scattered once, kept out of river and sea.
const PROPS = [];
for (let i = 0; i < 900; i++) {
  const x = -2400 + hash(i * 3 + 1) * 3900;
  const z = -700 + hash(i * 3 + 2) * 7600;
  if (Math.abs(x - riverX(z)) < 150 || x > COAST_X - 60) continue;
  const kind = hash(i * 7) < 0.16 ? 'house' : hash(i * 7) < 0.3 ? 'bale' : 'tree';
  PROPS.push({ x, z, kind, s: 0.8 + hash(i * 11) * 0.7, hue: hash(i * 13) });
}
const CLOUDS = [];
for (let i = 0; i < 46; i++) {
  CLOUDS.push({ x: -2600 + hash(i * 5 + 1) * 5200, y: 360 + hash(i * 5 + 2) * 170,
                z: -600 + hash(i * 5 + 3) * 8000, s: 34 + hash(i * 5 + 4) * 62 });
}

/* ---------- state ---------- */
const S = {};
function reset(diffIndex) {
  const d = DIFFS[diffIndex];
  Object.assign(S, {
    mode: 'fly',            // fly | win | crash | timeout
    diff: diffIndex,
    x: 0, y: 122, z: -40,   // already airborne, ring 1 ahead: no menu gate
    heading: 0, pitch: 0.02, roll: 0,
    speed: 74, throttle: 0.72,
    fuel: d.fuel, timeLeft: d.time, elapsed: 0,
    score: 0, parcels: 0, combo: 0, bestCombo: 0, centreHits: 0,
    msg: '', msgT: 0, popup: '', popupT: 0,
    paused: false, muted: false, shake: 0, propSpin: 0,
    particles: [], grade: '', endReason: '',
  });
  for (const r of RINGS) r.done = false;
}
reset(1);

/* ---------- input ---------- */
const keys = {};
let mouseX = 0.5, mouseY = 0.5, mouseSteer = false, audio = null;
const BUTTONS = []; // rebuilt each frame: {x,y,w,h,label,action,active}
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  startAudio();
  if (e.code === 'KeyR') reset(S.diff);
  if (e.code === 'KeyP') S.paused = !S.paused;
  if (e.code === 'KeyM') S.muted = !S.muted;
  if (e.code === 'Digit1') reset(0);
  if (e.code === 'Digit2') reset(1);
  if (e.code === 'Digit3') reset(2);
  if (e.code === 'Space' && S.mode !== 'fly') reset(S.diff);
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('mousemove', (e) => {
  mouseX = e.clientX / W; mouseY = e.clientY / H; mouseSteer = true;
});
canvas.addEventListener('wheel', (e) => {
  S.throttle = clamp(S.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
}, { passive: true });
canvas.addEventListener('pointerdown', (e) => {
  startAudio();
  for (const b of BUTTONS) {
    if (e.clientX >= b.x && e.clientX <= b.x + b.w &&
        e.clientY >= b.y && e.clientY <= b.y + b.h) { b.action(); return; }
  }
  mouseX = e.clientX / W; mouseY = e.clientY / H; mouseSteer = true;
});

/* ---------- sound: tiny synth, starts on first input ---------- */
function startAudio() {
  if (audio || typeof AudioContext === 'undefined') return;
  try {
    const ac = new AudioContext();
    const osc = ac.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 82;
    const gain = ac.createGain(); gain.gain.value = 0.0;
    const filt = ac.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 420;
    osc.connect(filt); filt.connect(gain); gain.connect(ac.destination); osc.start();
    audio = { ac, osc, gain };
  } catch (err) { audio = null; }
}
function beep(freq, dur, vol) {
  if (!audio || S.muted) return;
  const t = audio.ac.currentTime;
  const o = audio.ac.createOscillator(), g = audio.ac.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(audio.ac.destination); o.start(t); o.stop(t + dur);
}

/* ---------- flight model ---------- */
function nextRing() { return RINGS.find((r) => !r.done) || null; }
function overStrip() {
  for (const st of STRIPS) {
    if (Math.abs(S.x - st.x) < st.wid / 2 + 16 && Math.abs(S.z - st.z) < st.len / 2) return st;
  }
  return null;
}
function burst(x, y, z, colours, n, spread) {
  for (let i = 0; i < n; i++) {
    S.particles.push({
      x, y, z,
      vx: (hash(i * 3 + S.elapsed) - 0.5) * spread,
      vy: hash(i * 5 + S.elapsed) * spread * 0.8,
      vz: (hash(i * 7 + S.elapsed) - 0.5) * spread,
      life: 1.4 + hash(i) * 1.2, colour: colours[i % colours.length],
    });
  }
}
function endFlight(mode, reason) {
  S.mode = mode; S.endReason = reason; S.shake = mode === 'crash' ? 14 : 0;
  if (mode === 'win') {
    const bonus = Math.round(S.timeLeft) * 25 + Math.round(S.fuel) * 10;
    S.score += bonus;
    S.grade = S.score >= 8200 ? 'S' : S.score >= 6800 ? 'A' : S.score >= 5200 ? 'B' : 'C';
    burst(S.x, 26, S.z + 70, ['#ffd23f', '#e63946', '#2a9d8f', '#ffffff'], 90, 46);
    beep(880, 0.35, 0.12); setTimeout(() => beep(1318, 0.5, 0.12), 160);
  } else if (mode === 'crash') {
    burst(S.x, 14, S.z + 46, ['#ff7b00', '#e63946', '#555555', '#222222'], 110, 60);
    beep(90, 0.7, 0.2);
  } else {
    beep(220, 0.6, 0.12);
  }
}

function step(dt) {
  // particles always drift, even on the end screens
  for (const p of S.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= 26 * dt; if (p.y < 1) { p.y = 1; p.vy = 0; }
    p.life -= dt;
  }
  S.particles = S.particles.filter((p) => p.life > 0);
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 22);
  if (S.msgT > 0) S.msgT -= dt;
  if (S.popupT > 0) S.popupT -= dt;
  if (S.mode !== 'fly' || S.paused) return;

  const d = DIFFS[S.diff];
  S.elapsed += dt; S.timeLeft -= dt; S.propSpin += dt * (14 + S.throttle * 40);
  S.fuel -= dt * (0.5 + S.throttle * 0.62);

  // controls: arrows / A,D pitch+roll, W,S throttle, mouse steers too
  let pitchIn = 0, rollIn = 0;
  if (keys.ArrowUp) pitchIn -= 1;          // push stick: nose down
  if (keys.ArrowDown) pitchIn += 1;        // pull stick: nose up
  if (keys.ArrowLeft || keys.KeyA) rollIn -= 1;
  if (keys.ArrowRight || keys.KeyD) rollIn += 1;
  if (keys.KeyW || keys.ShiftLeft) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
  if (keys.KeyS || keys.ControlLeft) S.throttle = clamp(S.throttle - dt * 0.55, 0, 1);
  if (mouseSteer && !rollIn && !pitchIn) {
    rollIn = clamp((mouseX - 0.5) * 2.6, -1, 1);
    pitchIn = clamp((0.5 - mouseY) * 2.2, -1, 1);
    if (Math.abs(rollIn) < 0.08) rollIn = 0;
    if (Math.abs(pitchIn) < 0.08) pitchIn = 0;
  }
  S.roll = lerp(S.roll, rollIn * 0.95, Math.min(1, dt * 5));
  S.pitch = lerp(S.pitch, pitchIn * 0.42, Math.min(1, dt * 3.6));
  S.heading = angWrap(S.heading + S.roll * dt * (0.55 + S.speed / 260));

  // speed chases throttle, bleeds in a climb, builds in a dive
  const target = 26 + S.throttle * 82 - Math.sin(S.pitch) * 46;
  S.speed = lerp(S.speed, clamp(target, 18, 128), Math.min(1, dt * 0.9));
  const wind = Math.sin(S.elapsed * 0.7) * d.wind;
  S.x += (Math.sin(S.heading) * S.speed + wind) * dt;
  S.z += Math.cos(S.heading) * S.speed * dt;
  S.y += Math.sin(S.pitch) * S.speed * dt;
  if (S.speed < 36) { S.y -= (36 - S.speed) * dt * 0.55; S.msg = 'STALL — nose down, add throttle!'; S.msgT = 0.4; }
  if (S.y > 460) { S.y = 460; S.msg = 'Ceiling 460 m — the parcels are below you'; S.msgT = 0.4; }

  // delivery rings
  const ring = nextRing();
  if (ring) {
    const dx = S.x - ring.x, dy = S.y - ring.y, dz = S.z - ring.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < d.ringR) {
      ring.done = true; S.parcels += 1; S.combo += 1;
      S.bestCombo = Math.max(S.bestCombo, S.combo);
      const centre = dist < d.ringR * 0.45;
      if (centre) S.centreHits += 1;
      const pts = 400 + S.combo * 50 + (centre ? 250 : 0);
      S.score += pts;
      S.popup = (centre ? 'CENTRE HIT! +' : 'PARCEL DELIVERED +') + pts +
                '   ' + S.parcels + ' / 12';
      S.popupT = 1.6;
      burst(ring.x, ring.y, ring.z, ['#ffd23f', '#ffffff', '#2a9d8f'], 42, 34);
      beep(centre ? 1174 : 880, 0.22, 0.12);
      if (S.parcels === 12) { S.msg = 'All 12 delivered — land at COASTAL POST airstrip!'; S.msgT = 4; }
    }
  } else if (S.y < 26 && !overStrip()) {
    S.msg = 'Too low — climb, then line up on the strip'; S.msgT = 0.4;
  }

  // ground contact: a gentle touchdown on a strip wins once parcels are done
  if (S.y <= 3) {
    const strip = overStrip();
    S.y = 3;
    if (strip && S.speed < 63 && Math.abs(S.pitch) < 0.27 && S.parcels === 12) {
      endFlight('win', 'Touchdown at ' + strip.name + ' with all 12 parcels delivered.');
    } else if (strip && S.speed < 63 && Math.abs(S.pitch) < 0.27) {
      S.msg = 'Nice landing at ' + strip.name + ' — but ' + (12 - S.parcels) +
              ' parcels still aboard. Take off! (W)'; S.msgT = 3;
      S.y = 3; S.pitch = Math.max(S.pitch, 0); // roll along, can lift off again
      if (S.throttle > 0.55 && S.speed > 44) S.y = 6;
    } else {
      endFlight('crash', strip ? 'Came in too hot at ' + strip.name + '.' :
                                 'Ditched in the fields short of a strip.');
    }
  }
  if (S.mode === 'fly' && S.timeLeft <= 0) {
    S.timeLeft = 0;
    endFlight('timeout', S.parcels === 12 ?
              'All 12 delivered, but the clock beat the landing.' :
              'The post round ended with ' + (12 - S.parcels) + ' parcels undelivered.');
  }
  if (S.mode === 'fly' && S.fuel <= 0) {
    S.fuel = 0; S.throttle = 0;
    if (S.y <= 4) endFlight('timeout', 'Out of fuel on the ground, parcels undelivered.');
    else if (!S.msgT) { S.msg = 'FUEL EMPTY — glide for a strip!'; S.msgT = 1; }
  }
  if (audio) {
    audio.osc.frequency.value = 58 + S.throttle * 74 + S.speed * 0.22;
    audio.gain.gain.value = S.muted || S.mode !== 'fly' ? 0 : 0.016 + S.throttle * 0.02;
  }
}

/* ---------- projection ---------- */
function focal() { return H * 0.95; }
function horizonY() { return H * 0.44 + Math.sin(S.pitch) * H * 0.85; }
function project(x, y, z) {
  const dx = x - S.x, dz = z - S.z;
  const sh = Math.sin(S.heading), ch = Math.cos(S.heading);
  const depth = dx * sh + dz * ch;
  const side = dx * ch - dz * sh;
  if (depth < 6) return null;
  const f = focal();
  return { x: W / 2 + (side / depth) * f, y: horizonY() - ((y - S.y) / depth) * f,
           depth, scale: f / depth };
}
function quad(points, fill) {
  // transform to camera space, clip against the near plane, then project:
  // without this the runway vanishes the moment you are sitting on it.
  const sh = Math.sin(S.heading), ch = Math.cos(S.heading), f = focal();
  let poly = points.map(([x, y, z]) => {
    const dx = x - S.x, dz = z - S.z;
    return { side: dx * ch - dz * sh, up: y - S.y, depth: dx * sh + dz * ch };
  });
  const clipped = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if (a.depth >= 8) clipped.push(a);
    if ((a.depth >= 8) !== (b.depth >= 8)) {
      const t = (8 - a.depth) / (b.depth - a.depth);
      clipped.push({ side: lerp(a.side, b.side, t), up: lerp(a.up, b.up, t), depth: 8 });
    }
  }
  if (clipped.length < 3) return;
  ctx.fillStyle = fill; ctx.beginPath();
  clipped.forEach((p, i) => {
    const sx = W / 2 + (p.side / p.depth) * f;
    const sy = horizonY() - (p.up / p.depth) * f;
    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  });
  ctx.closePath(); ctx.fill();
}

const FIELD_COLOURS = ['#7ec850', '#a8d94e', '#e8d44d', '#5cb85c', '#c9e265',
                       '#8fd14f', '#d9b84a', '#6abe30', '#b5d99c', '#f2e394'];
function drawTerrain() {
  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY() + 4);
  sky.addColorStop(0, '#2f7fd0'); sky.addColorStop(0.65, '#79b8e8');
  sky.addColorStop(1, '#cfeaf7');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizonY() + 4);
  // sun, swinging with heading
  const sunA = angWrap(0.9 - S.heading);
  if (Math.abs(sunA) < 1.2) {
    const sx = W / 2 + Math.tan(sunA) * focal(), sy = H * 0.13;
    const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 130);
    glow.addColorStop(0, 'rgba(255,244,180,0.95)'); glow.addColorStop(1, 'rgba(255,244,180,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sx, sy, 130, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(sx, sy, 34, 0, TAU); ctx.fill();
  }
  // distant blue hills on the horizon, parallaxed by heading
  ctx.fillStyle = '#5b8cc0';
  ctx.beginPath(); ctx.moveTo(0, horizonY() + 2);
  for (let sx = 0; sx <= W; sx += 24) {
    const a = S.heading + (sx - W / 2) / focal();
    const hgt = 26 + Math.abs(Math.sin(a * 3.1)) * 58 + Math.sin(a * 7.3) * 14;
    ctx.lineTo(sx, horizonY() - hgt);
  }
  ctx.lineTo(W, horizonY() + 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let sx = 40; sx <= W; sx += 190) {
    const a = S.heading + (sx - W / 2) / focal();
    const hgt = 26 + Math.abs(Math.sin(a * 3.1)) * 58 + Math.sin(a * 7.3) * 14;
    ctx.beginPath(); ctx.moveTo(sx - 20, horizonY() - hgt + 16);
    ctx.lineTo(sx, horizonY() - hgt); ctx.lineTo(sx + 20, horizonY() - hgt + 16);
    ctx.closePath(); ctx.fill();
  }
  // ground base
  ctx.fillStyle = '#6abe30'; ctx.fillRect(0, horizonY(), W, H - horizonY());

  // patchwork fields + sea + beach, far cells first
  const cell = 340, range = 2900;
  const gx0 = Math.floor((S.x - range) / cell), gx1 = Math.ceil((S.x + range) / cell);
  const gz0 = Math.floor((S.z - 400) / cell), gz1 = Math.ceil((S.z + range) / cell);
  const cells = [];
  for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
    const cx = gx * cell + cell / 2, cz = gz * cell + cell / 2;
    const dx = cx - S.x, dz = cz - S.z;
    const depth = dx * Math.sin(S.heading) + dz * Math.cos(S.heading);
    if (depth < -200 || depth > range) continue;
    cells.push({ gx, gz, depth });
  }
  cells.sort((a, b) => b.depth - a.depth);
  for (const c of cells) {
    const x0 = c.gx * cell, z0 = c.gz * cell, x1 = x0 + cell, z1 = z0 + cell;
    let fill;
    if (x0 > COAST_X) fill = hash(c.gx * 31 + c.gz) < 0.5 ? '#1d7fb8' : '#2196c9';
    else if (x1 > COAST_X - 120) fill = '#f2e2a4'; // sand
    else fill = FIELD_COLOURS[Math.floor(hash(c.gx * 17.3 + c.gz * 9.1) * FIELD_COLOURS.length)];
    quad([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], fill);
  }
  // the river, a blue ribbon with a pale centre line
  for (let z = Math.floor((S.z - 300) / 220) * 220; z < S.z + 2900; z += 220) {
    const a = riverX(z), b = riverX(z + 220);
    quad([[a - 95, 0.4, z], [a + 95, 0.4, z], [b + 95, 0.4, z + 220], [b - 95, 0.4, z + 220]], '#2e9fd8');
    quad([[a - 26, 0.6, z], [a + 26, 0.6, z], [b + 26, 0.6, z + 220], [b - 26, 0.6, z + 220]], '#8fd8f2');
  }
  // airstrips: pale mown strip, white threshold bars, orange cones, name board
  for (const st of STRIPS) {
    const x0 = st.x - st.wid / 2, x1 = st.x + st.wid / 2;
    const z0 = st.z - st.len / 2, z1 = st.z + st.len / 2;
    quad([[x0, 0.8, z0], [x1, 0.8, z0], [x1, 0.8, z1], [x0, 0.8, z1]], '#d8cf9e');
    for (let i = 0; i < 7; i++) {
      const zz = z0 + 40 + i * (st.len - 80) / 6;
      quad([[st.x - 3, 1, zz], [st.x + 3, 1, zz], [st.x + 3, 1, zz + 34], [st.x - 3, 1, zz + 34]], '#ffffff');
    }
    for (const zz of [z0 + 8, z1 - 8]) {
      quad([[x0 + 4, 1, zz], [x1 - 4, 1, zz], [x1 - 4, 1, zz + 10], [x0 + 4, 1, zz + 10]], '#ffffff');
    }
    const board = project(st.x + st.wid / 2 + 26, 16, st.z);
    if (board && board.depth < 1500) {
      const bw = clamp(150 * board.scale, 30, 150);
      ctx.fillStyle = '#123a5c'; ctx.fillRect(board.x - bw / 2, board.y - bw * 0.16, bw, bw * 0.32);
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold ' + Math.max(9, bw * 0.17) + 'px Trebuchet MS, sans-serif';
      ctx.fillText(st.name, board.x, board.y);
    }
  }
}

function drawProps() {
  const items = [];
  for (const p of PROPS) {
    const pr = project(p.x, 0, p.z);
    if (pr && pr.depth < 2100 && pr.x > -80 && pr.x < W + 80) items.push({ p, pr });
  }
  for (const c of CLOUDS) {
    const pr = project(c.x, c.y, c.z);
    if (pr && pr.depth < 3400) items.push({ cloud: c, pr });
  }
  items.sort((a, b) => b.pr.depth - a.pr.depth);
  for (const it of items) {
    const { pr } = it;
    if (it.cloud) {
      const r = it.cloud.s * pr.scale;
      if (r < 4) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      for (const [ox, oy, orr] of [[0, 0, 1], [-0.8, 0.18, 0.66], [0.8, 0.15, 0.72], [0.25, -0.3, 0.6]]) {
        ctx.beginPath();
        ctx.ellipse(pr.x + ox * r, pr.y + oy * r * 0.5, orr * r, orr * r * 0.42, 0, 0, TAU);
        ctx.fill();
      }
      continue;
    }
    const p = it.p, s = pr.scale * p.s;
    if (p.kind === 'tree') {
      const th = 26 * s; if (th < 2) continue;
      ctx.fillStyle = '#7a4a21'; ctx.fillRect(pr.x - 1.6 * s, pr.y - th * 0.45, 3.2 * s, th * 0.45);
      ctx.fillStyle = p.hue < 0.5 ? '#2e7d32' : '#43a047';
      ctx.beginPath(); ctx.arc(pr.x, pr.y - th * 0.72, th * 0.42, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(pr.x - th * 0.14, pr.y - th * 0.86, th * 0.2, 0, TAU); ctx.fill();
    } else if (p.kind === 'house') {
      const hw = 30 * s, hh = 17 * s; if (hw < 3) continue;
      ctx.fillStyle = p.hue < 0.5 ? '#fff6e5' : '#ffe0b2';
      ctx.fillRect(pr.x - hw / 2, pr.y - hh, hw, hh);
      ctx.fillStyle = p.hue < 0.5 ? '#c0392b' : '#8e44ad';
      ctx.beginPath();
      ctx.moveTo(pr.x - hw * 0.62, pr.y - hh); ctx.lineTo(pr.x, pr.y - hh * 1.75);
      ctx.lineTo(pr.x + hw * 0.62, pr.y - hh); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2c3e50';
      ctx.fillRect(pr.x - hw * 0.12, pr.y - hh * 0.62, hw * 0.24, hh * 0.62);
    } else { // hay bale
      const r = 7 * s; if (r < 1.5) continue;
      ctx.fillStyle = '#e6c34a'; ctx.beginPath(); ctx.arc(pr.x, pr.y - r, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#b7950b'; ctx.lineWidth = Math.max(1, s);
      ctx.beginPath(); ctx.arc(pr.x, pr.y - r, r * 0.55, 0, TAU); ctx.stroke();
    }
  }
}

function drawRings() {
  const target = nextRing();
  // far rings first so the next one pops on top
  const upcoming = RINGS.filter((r) => !r.done).slice(0, 3);
  const sorted = upcoming
    .map((r) => ({ r, pr: project(r.x, r.y, r.z) }))
    .filter((o) => o.pr).sort((a, b) => b.pr.depth - a.pr.depth);
  for (const { r, pr } of sorted) {
    const isTarget = r === target;
    const rad = DIFFS[S.diff].ringR * pr.scale;
    if (rad < 3) continue;
    const pulse = isTarget ? 1 + Math.sin(performance.now() / 180) * 0.05 : 1;
    // beacon pillar of light down to the fields, so the ring reads at distance
    const foot = project(r.x, 0, r.z);
    if (foot && isTarget) {
      const grad = ctx.createLinearGradient(0, pr.y, 0, foot.y);
      grad.addColorStop(0, 'rgba(255,210,63,0.5)'); grad.addColorStop(1, 'rgba(255,210,63,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(pr.x - rad * 0.16, pr.y, rad * 0.32, Math.max(0, foot.y - pr.y));
    }
    ctx.lineWidth = Math.max(3, rad * (isTarget ? 0.16 : 0.11));
    ctx.strokeStyle = isTarget ? '#ffd23f' : 'rgba(255,255,255,0.75)';
    ctx.shadowColor = isTarget ? '#ff9f1c' : 'transparent';
    ctx.shadowBlur = isTarget ? 26 : 0;
    ctx.beginPath(); ctx.arc(pr.x, pr.y, rad * pulse, 0, TAU); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1.5, rad * 0.05);
    ctx.strokeStyle = isTarget ? '#ffffff' : 'rgba(255,210,63,0.8)';
    ctx.beginPath(); ctx.arc(pr.x, pr.y, rad * pulse * 0.86, 0, TAU); ctx.stroke();
    // parcel icon + number at the top of the ring
    const idx = RINGS.indexOf(r) + 1;
    ctx.fillStyle = isTarget ? '#e63946' : '#5b8cc0';
    const bw = clamp(rad * 0.34, 12, 54);
    ctx.fillRect(pr.x - bw / 2, pr.y - rad * pulse - bw * 0.72, bw, bw * 0.72);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + bw * 0.52 + 'px Trebuchet MS, sans-serif';
    ctx.fillText(String(idx), pr.x, pr.y - rad * pulse - bw * 0.36);
    if (isTarget && pr.depth > 60) {
      ctx.font = 'bold ' + clamp(rad * 0.3, 13, 30) + 'px Trebuchet MS, sans-serif';
      ctx.fillStyle = '#123a5c';
      ctx.fillText(Math.round(pr.depth) + ' m', pr.x, pr.y + rad * pulse + 20);
    }
  }
  // guide arrow when the next ring is off-screen or behind
  if (target && S.mode === 'fly') {
    const pr = project(target.x, target.y, target.z);
    const bearing = angWrap(Math.atan2(target.x - S.x, target.z - S.z) - S.heading);
    if (!pr || pr.x < 40 || pr.x > W - 40 || pr.y < 70 || pr.y > H - 60) {
      const ax = clamp(W / 2 + Math.sin(bearing) * W * 0.42, 56, W - 56);
      const ay = Math.abs(bearing) > 2.4 ? H - 110 : 120;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(bearing);
      ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#123a5c'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(19, 16); ctx.lineTo(0, 6);
      ctx.lineTo(-19, 16); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#123a5c'; ctx.textAlign = 'center';
      ctx.font = 'bold 17px Trebuchet MS, sans-serif';
      const dist = Math.round(Math.hypot(target.x - S.x, target.z - S.z));
      ctx.fillText('PARCEL ' + (S.parcels + 1) + ' · ' + dist + ' m', ax, ay + 44);
    }
  }
}

/* The post-plane, huge in frame: red wings, white fuselage, parcel crate slung
   underneath, RP-12 on the wing. Drawn from behind and slightly above. */
function drawPlane() {
  // ground shadow first
  const sh = project(S.x, 0.5, S.z + 26);
  if (sh) {
    const r = clamp(16 * sh.scale, 8, 190);
    ctx.fillStyle = 'rgba(20,50,20,0.35)';
    ctx.beginPath(); ctx.ellipse(sh.x, sh.y, r, r * 0.3, 0, 0, TAU); ctx.fill();
  }
  const cx = W / 2 + S.roll * W * 0.035 + (S.shake ? (hash(S.elapsed * 91) - 0.5) * S.shake : 0);
  const cy = H * 0.66 - Math.sin(S.pitch) * H * 0.16 +
             Math.sin(performance.now() / 420) * 3 +
             (S.shake ? (hash(S.elapsed * 57) - 0.5) * S.shake : 0);
  const u = Math.min(W, H * 1.55) / 100; // one unit; wingspan = 56u
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(S.roll * 0.82);
  if (S.mode === 'crash') ctx.rotate(0.5);
  // main wing
  const wingGrad = ctx.createLinearGradient(-28 * u, 0, 28 * u, 0);
  wingGrad.addColorStop(0, '#b91c1c'); wingGrad.addColorStop(0.5, '#e63946');
  wingGrad.addColorStop(1, '#b91c1c');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-28 * u, 1.5 * u); ctx.lineTo(-6 * u, -2.6 * u); ctx.lineTo(6 * u, -2.6 * u);
  ctx.lineTo(28 * u, 1.5 * u); ctx.lineTo(27 * u, 5.2 * u); ctx.lineTo(6 * u, 3.4 * u);
  ctx.lineTo(-6 * u, 3.4 * u); ctx.lineTo(-27 * u, 5.2 * u); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#7f1d1d'; ctx.lineWidth = 0.35 * u; ctx.stroke();
  // white wing stripes + registration
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-24.5 * u, 1.1 * u, 3.4 * u, 3.6 * u);
  ctx.fillRect(21.1 * u, 1.1 * u, 3.4 * u, 3.6 * u);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold ' + 3.1 * u + 'px Trebuchet MS, sans-serif';
  ctx.fillText('RP-12', -14.5 * u, 2.2 * u);
  ctx.fillText('POST', 14.5 * u, 2.2 * u);
  // fuselage, nose away from us
  const fuseGrad = ctx.createLinearGradient(-4 * u, 0, 4 * u, 0);
  fuseGrad.addColorStop(0, '#d7dde3'); fuseGrad.addColorStop(0.5, '#ffffff');
  fuseGrad.addColorStop(1, '#c3ccd4');
  ctx.fillStyle = fuseGrad;
  ctx.beginPath();
  ctx.moveTo(0, -11.5 * u);
  ctx.bezierCurveTo(4.4 * u, -9.5 * u, 4.9 * u, -3 * u, 4.1 * u, 3 * u);
  ctx.bezierCurveTo(3.4 * u, 8 * u, 2.0 * u, 12 * u, 0, 13.2 * u);
  ctx.bezierCurveTo(-2.0 * u, 12 * u, -3.4 * u, 8 * u, -4.1 * u, 3 * u);
  ctx.bezierCurveTo(-4.9 * u, -3 * u, -4.4 * u, -9.5 * u, 0, -11.5 * u);
  ctx.fill(); ctx.strokeStyle = '#8a97a3'; ctx.lineWidth = 0.3 * u; ctx.stroke();
  // red cheatline + tail fin
  ctx.fillStyle = '#e63946'; ctx.fillRect(-4.2 * u, 4.4 * u, 8.4 * u, 1.4 * u);
  ctx.beginPath();
  ctx.moveTo(-0.8 * u, 9 * u); ctx.lineTo(0, 4.2 * u); ctx.lineTo(0.8 * u, 9 * u);
  ctx.lineTo(0.8 * u, 13.6 * u); ctx.lineTo(-0.8 * u, 13.6 * u); ctx.closePath();
  ctx.fillStyle = '#e63946'; ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold ' + 2.2 * u + 'px Trebuchet MS, sans-serif';
  ctx.fillText('12', 0, 11.4 * u);
  // tailplane
  ctx.fillStyle = '#c62828';
  ctx.beginPath();
  ctx.moveTo(-10.5 * u, 12.6 * u); ctx.lineTo(10.5 * u, 12.6 * u);
  ctx.lineTo(9.6 * u, 15.4 * u); ctx.lineTo(-9.6 * u, 15.4 * u); ctx.closePath(); ctx.fill();
  // canopy with the pilot's helmet
  ctx.fillStyle = '#173a52';
  ctx.beginPath(); ctx.ellipse(0, -3.6 * u, 2.7 * u, 3.6 * u, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#7fd4f7';
  ctx.beginPath(); ctx.ellipse(-0.8 * u, -4.7 * u, 1.6 * u, 2.3 * u, -0.25, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath(); ctx.arc(0, -1.6 * u, 1.45 * u, 0, TAU); ctx.fill();
  ctx.fillStyle = '#123a5c'; ctx.fillRect(-1.45 * u, -2.05 * u, 2.9 * u, 0.7 * u);
  // parcel crate slung under the belly, count stencilled on it
  ctx.fillStyle = '#b07a3f';
  ctx.fillRect(-3.1 * u, 6.0 * u, 6.2 * u, 3.9 * u);
  ctx.strokeStyle = '#7a4a21'; ctx.lineWidth = 0.4 * u;
  ctx.strokeRect(-3.1 * u, 6.0 * u, 6.2 * u, 3.9 * u);
  ctx.beginPath(); ctx.moveTo(-3.1 * u, 7.95 * u); ctx.lineTo(3.1 * u, 7.95 * u); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold ' + 2.5 * u + 'px Trebuchet MS, sans-serif';
  ctx.fillText(String(12 - S.parcels), 0, 8.0 * u);
  // wheels + struts
  ctx.strokeStyle = '#37474f'; ctx.lineWidth = 0.55 * u;
  ctx.beginPath(); ctx.moveTo(-4.6 * u, 4.4 * u); ctx.lineTo(-6.4 * u, 8.6 * u);
  ctx.moveTo(4.6 * u, 4.4 * u); ctx.lineTo(6.4 * u, 8.6 * u); ctx.stroke();
  ctx.fillStyle = '#263238';
  ctx.beginPath(); ctx.ellipse(-6.6 * u, 9.6 * u, 1.5 * u, 2.1 * u, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(6.6 * u, 9.6 * u, 1.5 * u, 2.1 * u, 0, 0, TAU); ctx.fill();
  // propeller blur at the nose
  if (S.mode === 'fly' && S.throttle > 0.03) {
    ctx.save(); ctx.translate(0, -11.3 * u);
    ctx.fillStyle = 'rgba(38,50,56,0.18)';
    ctx.beginPath(); ctx.ellipse(0, 0, 8.6 * u, 1.15 * u, Math.sin(S.propSpin) * 0.22, 0, TAU); ctx.fill();
    ctx.fillStyle = '#37474f';
    ctx.beginPath(); ctx.arc(0, 0, 1.15 * u, 0, TAU); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  // wingtip vapour trails in a hard bank
  if (Math.abs(S.roll) > 0.55 && S.mode === 'fly') {
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (const sgn of [-1, 1]) {
      const tx = cx + Math.cos(S.roll * 0.82) * sgn * 27 * u;
      const ty = cy + Math.sin(S.roll * 0.82) * sgn * 27 * u + 3 * u;
      ctx.beginPath(); ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx - sgn * 30, ty + 46, tx - sgn * 74, ty + 104); ctx.stroke();
    }
  }
}

function drawParticles() {
  for (const p of S.particles) {
    const pr = project(p.x, p.y, p.z);
    if (!pr) continue;
    const r = clamp(2.6 * pr.scale, 1.5, 15) * clamp(p.life, 0, 1);
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(pr.x, pr.y, r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/* ---------- HUD ---------- */
function panel(x, y, w, h, alpha) {
  ctx.fillStyle = 'rgba(10,38,64,' + (alpha || 0.78) + ')';
  ctx.strokeStyle = 'rgba(255,210,63,0.9)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
}
function gauge(x, y, label, value, unit, frac, colour) {
  panel(x, y, 158, 74);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 15px Trebuchet MS, sans-serif';
  ctx.fillText(label, x + 14, y + 24);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 34px Trebuchet MS, sans-serif';
  ctx.fillText(value, x + 14, y + 60);
  const valueW = ctx.measureText(value).width;
  ctx.font = 'bold 15px Trebuchet MS, sans-serif'; ctx.fillStyle = '#bfe3f7';
  ctx.fillText(unit, x + 20 + valueW, y + 60);
  if (frac < 0) return;
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x + 104, y + 14, 42, 46);
  ctx.fillStyle = colour;
  const fh = 46 * clamp(frac, 0, 1);
  ctx.fillRect(x + 104, y + 14 + 46 - fh, 42, fh);
}
function drawHUD() {
  BUTTONS.length = 0;
  // title banner, top-left, over live flight (never a menu gate)
  panel(16, 14, 396, 86, 0.92);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 37px Trebuchet MS, sans-serif';
  ctx.fillText('RIVERPOST 12', 34, 56);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 17px Trebuchet MS, sans-serif';
  ctx.fillText('12 parcels · 90 seconds · 3 airstrips', 34, 84);
  // parcel pips
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i < S.parcels ? '#2a9d8f' : 'rgba(255,255,255,0.28)';
    ctx.fillRect(302 + (i % 6) * 17, 28 + Math.floor(i / 6) * 22, 13, 16);
  }
  // score + clock, top-right
  panel(W - 300, 14, 284, 86, 0.92);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 15px Trebuchet MS, sans-serif';
  ctx.fillText('SCORE', W - 196, 38); ctx.fillText('TIME LEFT', W - 36, 38);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 36px Trebuchet MS, sans-serif';
  ctx.fillText(String(S.score), W - 196, 80);
  ctx.fillStyle = S.timeLeft < 15 ? '#ff5964' : '#ffffff';
  ctx.fillText(Math.ceil(S.timeLeft) + 's', W - 36, 80);
  // compass tape, top-centre
  const cw = 284, cx0 = W / 2 - cw / 2;
  panel(cx0, 14, cw, 46, 0.7);
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  ctx.textAlign = 'center';
  for (let i = -4; i <= 4; i++) {
    const deg = Math.round(((S.heading * 180 / Math.PI) + i * 15) / 15) * 15;
    const off = (deg - S.heading * 180 / Math.PI) * 2.1;
    if (Math.abs(off) > cw / 2 - 16) continue;
    const norm = ((deg % 360) + 360) % 360;
    ctx.fillStyle = norm % 45 === 0 ? '#ffd23f' : '#bfe3f7';
    ctx.font = 'bold ' + (norm % 45 === 0 ? 19 : 13) + 'px Trebuchet MS, sans-serif';
    ctx.fillText(norm % 45 === 0 ? names[norm / 45] : String(norm), W / 2 + off, 44);
  }
  ctx.fillStyle = '#e63946';
  ctx.beginPath(); ctx.moveTo(W / 2 - 8, 16); ctx.lineTo(W / 2 + 8, 16);
  ctx.lineTo(W / 2, 28); ctx.closePath(); ctx.fill();
  // left gauges: altitude, speed, heading
  const hdg = Math.round(((S.heading * 180 / Math.PI) % 360 + 360) % 360);
  gauge(16, 118, 'ALTITUDE', String(Math.max(0, Math.round(S.y))), 'm', S.y / 320, '#4cc9f0');
  gauge(16, 204, 'AIRSPEED', String(Math.round(S.speed * 1.94)), 'kt', S.speed / 128,
        S.speed < 36 ? '#ff5964' : '#2a9d8f');
  gauge(16, 290, 'HEADING', String(hdg).padStart(3, '0') + '°', names[Math.round(hdg / 45) % 8], -1, '#ffd23f');
  // right: fuel + throttle
  panel(W - 190, 118, 174, 178);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 15px Trebuchet MS, sans-serif';
  ctx.fillText('FUEL', W - 172, 144); ctx.fillText('THROTTLE  W/S', W - 172, 216);
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(W - 172, 154, 138, 24);
  ctx.fillStyle = S.fuel < 22 ? '#ff5964' : '#ffd23f';
  ctx.fillRect(W - 172, 154, 138 * clamp(S.fuel / 100, 0, 1), 24);
  ctx.fillStyle = '#123a5c'; ctx.font = 'bold 16px Trebuchet MS, sans-serif';
  ctx.fillText(Math.round(S.fuel) + '%', W - 166, 172);
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(W - 172, 226, 138, 24);
  ctx.fillStyle = '#2a9d8f'; ctx.fillRect(W - 172, 226, 138 * S.throttle, 24);
  ctx.fillStyle = '#ffffff'; ctx.fillText(Math.round(S.throttle * 100) + '%', W - 166, 244);
  if (S.combo > 1) {
    ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 20px Trebuchet MS, sans-serif';
    ctx.fillText('COMBO ×' + S.combo, W - 172, 272);
  }
  drawMinimap();
  // difficulty + utility buttons, bottom-left (all live)
  const labels = ['1 EASY 125s', '2 NORMAL 90s', '3 HARD 75s'];
  labels.forEach((label, i) => {
    const bx = 16 + i * 138, by = H - 104;
    BUTTONS.push({ x: bx, y: by, w: 130, h: 38, action: () => reset(i) });
    ctx.fillStyle = S.diff === i ? '#e63946' : 'rgba(10,38,64,0.78)';
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(bx, by, 130, 38, 9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.fillText(label, bx + 65, by + 24);
  });
  const utils = [
    ['↻ RESTART (R)', () => reset(S.diff)],
    [S.paused ? '▶ RESUME (P)' : '❚❚ PAUSE (P)', () => { S.paused = !S.paused; }],
    [S.muted ? '🔇 SOUND (M)' : '🔊 SOUND (M)', () => { S.muted = !S.muted; }],
  ];
  utils.forEach(([label, action], i) => {
    const bx = 16 + i * 138, by = H - 58;
    BUTTONS.push({ x: bx, y: by, w: 130, h: 38, action });
    ctx.fillStyle = 'rgba(10,38,64,0.78)'; ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.roundRect(bx, by, 130, 38, 9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
    ctx.font = 'bold 14px Trebuchet MS, sans-serif';
    ctx.fillText(label, bx + 65, by + 24);
  });
  // controls footer
  ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(10,38,64,0.85)';
  ctx.font = 'bold 16px Trebuchet MS, sans-serif';
  ctx.fillText('Mouse / ←→ bank · ↑↓ pitch · W/S throttle · thread gold rings · land slow on the strip',
               W / 2 + 205, H - 14);
  // popups + warnings
  if (S.popupT > 0) {
    ctx.globalAlpha = clamp(S.popupT, 0, 1);
    ctx.font = 'bold 42px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 7; ctx.strokeStyle = '#123a5c';
    ctx.strokeText(S.popup, W / 2, H * 0.24);
    ctx.fillStyle = '#ffd23f'; ctx.fillText(S.popup, W / 2, H * 0.24);
    ctx.globalAlpha = 1;
  }
  if (S.msgT > 0 && S.mode === 'fly') {
    ctx.font = 'bold 24px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 6; ctx.strokeStyle = '#123a5c';
    ctx.strokeText(S.msg, W / 2, H * 0.32);
    ctx.fillStyle = '#ffffff'; ctx.fillText(S.msg, W / 2, H * 0.32);
  }
  if (S.paused) {
    ctx.fillStyle = 'rgba(10,38,64,0.55)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
    ctx.font = 'bold 54px Trebuchet MS, sans-serif';
    ctx.fillText('PAUSED — press P to fly on', W / 2, H / 2);
  }
}

function drawMinimap() {
  const mw = 196, mh = 250, mx = W - mw - 16, my = H - mh - 46;
  panel(mx, my, mw, mh, 0.95);
  ctx.fillStyle = '#ffd23f'; ctx.textAlign = 'left';
  ctx.font = 'bold 14px Trebuchet MS, sans-serif';
  ctx.fillText('LARKSPUR VALLEY', mx + 12, my + 22);
  const mapX = (x) => mx + 14 + ((x + 1100) / 2900) * (mw - 28);
  const mapY = (z) => my + mh - 16 - ((z + 600) / 7300) * (mh - 52);
  // river + coast
  ctx.strokeStyle = '#2e9fd8'; ctx.lineWidth = 5; ctx.beginPath();
  for (let z = -600; z <= 6700; z += 300) {
    const px = mapX(riverX(z)), py = mapY(z);
    if (z === -600) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(33,150,201,0.55)';
  ctx.fillRect(mapX(COAST_X), my + 30, mx + mw - mapX(COAST_X) - 6, mh - 46);
  // route line through the rings
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(mapX(0), mapY(-40));
  for (const r of RINGS) ctx.lineTo(mapX(r.x), mapY(r.z));
  ctx.lineTo(mapX(STRIPS[2].x), mapY(STRIPS[2].z)); ctx.stroke(); ctx.setLineDash([]);
  for (const st of STRIPS) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mapX(st.x) - 3, mapY(st.z) - 9, 6, 18);
  }
  RINGS.forEach((r, i) => {
    ctx.fillStyle = r.done ? '#2a9d8f' : (nextRing() === r ? '#ffd23f' : '#ffffff');
    ctx.beginPath(); ctx.arc(mapX(r.x), mapY(r.z), nextRing() === r ? 7 : 5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#123a5c'; ctx.textAlign = 'center';
    ctx.font = 'bold 9px Trebuchet MS, sans-serif';
    ctx.fillText(String(i + 1), mapX(r.x), mapY(r.z) + 3);
  });
  // the plane, as a red arrow
  ctx.save(); ctx.translate(mapX(S.x), mapY(S.z)); ctx.rotate(S.heading);
  ctx.fillStyle = '#e63946'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4);
  ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawEnd() {
  if (S.mode === 'fly') return;
  const win = S.mode === 'win';
  const bw = 620, bh = 322, bx = W / 2 - bw / 2, by = H * 0.13;
  panel(bx, by, bw, bh, 0.9);
  ctx.textAlign = 'center';
  ctx.fillStyle = win ? '#2a9d8f' : '#ff5964';
  ctx.font = 'bold 52px Trebuchet MS, sans-serif';
  ctx.fillText(win ? '✉ ROUND COMPLETE!' :
               S.mode === 'crash' ? '💥 CRASHED' : '⏰ OUT OF TIME', W / 2, by + 66);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 21px Trebuchet MS, sans-serif';
  ctx.fillText(S.endReason, W / 2, by + 106);
  ctx.font = 'bold 23px Trebuchet MS, sans-serif'; ctx.fillStyle = '#ffd23f';
  ctx.fillText('Parcels ' + S.parcels + '/12   ·   Centre hits ' + S.centreHits +
               '   ·   Best combo ×' + S.bestCombo, W / 2, by + 150);
  ctx.fillText('Time left ' + Math.max(0, Math.ceil(S.timeLeft)) + 's   ·   Fuel ' +
               Math.max(0, Math.round(S.fuel)) + '%   ·   ' + DIFFS[S.diff].name, W / 2, by + 188);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 44px Trebuchet MS, sans-serif';
  ctx.fillText('SCORE ' + S.score + (win ? '    GRADE ' + S.grade : ''), W / 2, by + 240);
  const label = '↻ FLY THE ROUND AGAIN (R)';
  const btnW = 380, btnX = W / 2 - btnW / 2, btnY = by + bh - 64;
  BUTTONS.push({ x: btnX, y: btnY, w: btnW, h: 46, action: () => reset(S.diff) });
  ctx.fillStyle = '#e63946'; ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(btnX, btnY, btnW, 46, 11); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 21px Trebuchet MS, sans-serif';
  ctx.fillText(label, W / 2, btnY + 30);
}

function render() {
  ctx.save();
  if (S.shake > 0) ctx.translate((hash(S.elapsed * 131) - 0.5) * S.shake,
                                  (hash(S.elapsed * 149) - 0.5) * S.shake);
  drawTerrain();
  drawRings();
  drawProps();
  drawParticles();
  drawPlane();
  ctx.restore();
  drawHUD();
  drawEnd();
}

/* ---------- screenshot scenes (?shot=1..4): real states of the real game ---------- */
const params = new URLSearchParams(location.search);
function setupShot(n) {
  reset(1);
  if (n === 1) { // live flight, title up, ring 1 glowing ahead over the river bend
    S.x = -118; S.y = 124; S.z = 60; S.heading = 0.0; S.roll = -0.1;
    S.score = 0; S.timeLeft = 87; S.fuel = 96;
  } else if (n === 2) { // threading ring 6, banked, delivery popup still up
    for (let i = 0; i < 5; i++) RINGS[i].done = true;
    S.parcels = 5; S.combo = 5; S.bestCombo = 5; S.centreHits = 2;
    const r = RINGS[5];
    S.x = r.x - 26; S.y = r.y + 4; S.z = r.z - 210; S.heading = 0.12; S.roll = 0.52;
    S.pitch = 0.06; S.score = 3650; S.timeLeft = 58; S.fuel = 71;
    S.popup = 'CENTRE HIT! +900   5 / 12'; S.popupT = 1.6;
    burst(r.x, r.y, r.z, ['#ffd23f', '#ffffff', '#2a9d8f'], 42, 34);
    for (let i = 0; i < 14; i++) step(1 / 30);
    S.popupT = 1.6;
  } else if (n === 3) { // win: parked on Coastal Post, confetti falling
    for (const r of RINGS) r.done = true;
    S.parcels = 12; S.combo = 9; S.bestCombo = 9; S.centreHits = 5;
    S.x = STRIPS[2].x; S.y = 3; S.z = STRIPS[2].z - 60; S.heading = 0;
    S.speed = 0; S.throttle = 0; S.timeLeft = 21; S.fuel = 34; S.score = 7150;
    endFlight('win', 'Touchdown at COASTAL POST with all 12 parcels delivered.');
    for (let i = 0; i < 22; i++) step(1 / 30);
  } else if (n === 4) { // crash: ditched in the fields, smoke and flame
    for (let i = 0; i < 7; i++) RINGS[i].done = true;
    S.parcels = 7; S.bestCombo = 4; S.centreHits = 2;
    S.x = 240; S.y = 3; S.z = 3560; S.heading = 0.7; S.roll = 0.4;
    S.speed = 0; S.throttle = 0; S.timeLeft = 39; S.fuel = 52; S.score = 3980;
    endFlight('crash', 'Ditched in the fields short of a strip.');
    S.shake = 0;
    for (let i = 0; i < 16; i++) step(1 / 30);
    burst(S.x + 18, 20, S.z + 52, ['#555555', '#333333', '#ff7b00'], 46, 22);
    for (let i = 0; i < 8; i++) step(1 / 30);
  }
}

/* ---------- headless self-test (?autotest=1): autopilot + crash dive ---------- */
function autopilotStep(dt) {
  const ring = nextRing();
  const stripDist = Math.hypot(STRIPS[2].x - S.x, STRIPS[2].z - S.z);
  const aligned = Math.abs(S.x - STRIPS[2].x) < 70;
  const target = ring || { x: STRIPS[2].x, y: (stripDist < 700 && aligned) ? 0 : 34, z: STRIPS[2].z + 160 };
  const want = Math.atan2(target.x - S.x, target.z - S.z);
  const err = angWrap(want - S.heading);
  keys.ArrowLeft = err < -0.025; keys.ArrowRight = err > 0.025;
  keys.ArrowDown = (ring && S.y < target.y - 6) || (!ring && S.y < 4 && S.speed > 50); // climb / flare
  keys.ArrowUp = S.y > target.y + (ring ? 10 : 3) && (ring || S.pitch > -0.16); // descend, gently on final
  S.throttle = ring ? 0.92 : (S.speed < 40 ? 0.5 : stripDist < 800 ? 0.2 : 0.32);
  mouseSteer = false;
  step(dt);
}
function runAutotest() {
  const out = [];
  reset(0); // EASY: generous rings for the scripted pilot
  let guard = 0;
  while (S.mode === 'fly' && guard++ < 60 * 180) autopilotStep(1 / 60);
  out.push('autopilot mode=' + S.mode + ' parcels=' + S.parcels + '/12 score=' + S.score +
           ' end=' + S.endReason + ' speed=' + Math.round(S.speed) + ' pitch=' + S.pitch.toFixed(2) +
           ' pos=' + Math.round(S.x) + ',' + Math.round(S.z) +
           ' strip=' + Math.round(STRIPS[2].x) + ',' + Math.round(STRIPS[2].z));
  reset(1);
  for (const k in keys) keys[k] = false;
  keys.ArrowUp = true; S.throttle = 0.9; mouseSteer = false; // dive into the fields
  guard = 0;
  while (S.mode === 'fly' && guard++ < 60 * 30) step(1 / 60);
  keys.ArrowUp = false;
  out.push('dive mode=' + S.mode);
  reset(1); S.timeLeft = 0.01; step(1 / 30);
  out.push('clock mode=' + S.mode);
  const el = document.getElementById('test-result');
  el.textContent = 'AUTOTEST ' + out.join(' | ');
  document.title = el.textContent;
  setupShot(1);
}

/* ---------- main loop ---------- */
if (params.has('shot')) {
  setupShot(Number(params.get('shot')) || 1);
  try {
    render();
    document.getElementById('test-result').textContent =
      'SHOT OK ' + W + 'x' + H + ' canvas ' + canvas.width + 'x' + canvas.height;
  } catch (err) {
    document.getElementById('test-result').textContent = 'SHOT ERROR ' + err.message;
    document.title = 'SHOT ERROR ' + err.message;
  }
} else if (params.has('autotest')) {
  runAutotest();
  render();
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    step(dt);
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
window.__riverpost = { S, RINGS, STRIPS, reset, step, nextRing };
