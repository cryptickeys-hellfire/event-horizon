// Rift transition, time-dilation machine and the M87* dot-matrix reveal.
import { createBlackHole } from './blackhole.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/* ---------- Rift: the screen cracks along a jagged line of pixels that tears open ---------- */
export function createRift(canvas) {
  const ctx = canvas.getContext('2d');
  let p = 0;
  function draw(t) {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(r.width * dpr)) { canvas.width = r.width * dpr; canvas.height = r.height * dpr; }
    const w = r.width, h = r.height, B = Math.max(6, Math.round(w / 160));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, w, h);
    const open = Math.pow(clamp((p - 0.12) / 0.8), 1.8) * h * 0.75;
    const flick = p > 0.02 ? 1 : 0;
    const cols = Math.ceil(w / B);
    for (let i = 0; i < cols; i++) {
      const x = i * B;
      const cy = h * 0.5 + Math.sin(i * 0.09) * h * 0.06 + (hash(Math.floor(i / 3)) - 0.5) * h * 0.05;
      const jag = (hash(i * 1.7) * 0.6 + 0.4);
      const g = (open * jag + (2 + hash(i + Math.floor(t * 12)) * 5) * flick * (open < 8 ? 1 : 0)) ;
      if (g <= 0) continue;
      const y0 = Math.floor((cy - g) / B) * B, y1 = Math.ceil((cy + g) / B) * B;
      ctx.clearRect(x, y0, B, y1 - y0);
      // hot pixel debris along both edges
      for (let k = 0; k < 3; k++) {
        if (hash(i * 9 + k + Math.floor(t * 8)) > 0.55) {
          const side = k % 2 ? -1 : 1, off = (1 + Math.floor(hash(i * 3 + k) * 4)) * B;
          const yy = side > 0 ? y1 + off - B : y0 - off;
          ctx.fillStyle = hash(i + k) > 0.6 ? '#fff1e8' : '#ff6a1a';
          ctx.globalAlpha = 0.35 + hash(i * k + 1) * 0.65;
          ctx.fillRect(x, yy, B - 1, B - 1);
        }
      }
      ctx.globalAlpha = 1;
    }
  }
  return { set(v) { p = v; }, draw };
}

/* ---------- Time machine ---------- */
const G = 6.674e-11, C = 2.998e8, MSUN = 1.989e30;
const HOLES = [
  { name: 'Sagittarius A*', m: 4.3e6, note: 'our galaxy' },
  { name: 'M87*', m: 6.5e9, note: 'the photographed one' },
  { name: 'Stellar', m: 10, note: '10 Suns' },
];
function fmtDur(sec) {
  if (!isFinite(sec)) return '∞';
  const y = sec / 31557600;
  if (y >= 1e6) return `${(y / 1e6).toFixed(1)} million years`;
  if (y >= 2) return `${y.toLocaleString(undefined, { maximumFractionDigits: y < 100 ? 1 : 0 })} years`;
  const d = sec / 86400; if (d >= 2) return `${d.toFixed(1)} days`;
  const h = sec / 3600; if (h >= 1.01) return `${h.toFixed(2)} hours`;
  return `${(sec / 60).toFixed(1)} minutes`;
}
function fmtClock(sec) {
  const y = Math.floor(sec / 31557600); sec -= y * 31557600;
  const d = Math.floor(sec / 86400); sec -= d * 86400;
  const hh = String(Math.floor(sec / 3600)).padStart(2, '0'), mm = String(Math.floor(sec / 60) % 60).padStart(2, '0'), ss = String(Math.floor(sec) % 60).padStart(2, '0');
  return `${y ? `${y.toLocaleString()}y ` : ''}${y || d ? `${d}d ` : ''}${hh}:${mm}:${ss}`;
}
function fmtLen(m) {
  if (m >= 1e9) return `${(m / 1.496e11).toFixed(2)} AU`;
  if (m >= 1000) return `${(m / 1000).toLocaleString(undefined, { maximumFractionDigits: 0 })} km`;
  if (m >= 1) return `${m.toFixed(1)} m`;
  if (m >= 1e-3) return `${(m * 1000).toFixed(1)} mm`;
  if (m >= 1e-6) return `${(m * 1e6).toFixed(1)} µm`;
  return `${(m * 1e9).toFixed(2)} nm`;
}
export function createTimeMachine(els) {
  const bh = createBlackHole(els.canvas, { scale: 0.45, cam: 20, reveal: 1 });
  const st = { hole: 0, lg: 0, you: 0, earth: 0, last: performance.now(), visible: false };
  new IntersectionObserver(([e]) => { st.visible = e.isIntersecting; st.last = performance.now(); }).observe(els.canvas);
  HOLES.forEach((h, i) => {
    const b = document.createElement('button'); b.innerHTML = `${h.name}<small>${h.note}</small>`;
    b.onclick = () => { st.hole = i; [...els.pick.children].forEach((c, k) => c.classList.toggle('on', k === i)); update(); };
    els.pick.append(b);
  });
  els.pick.children[0].classList.add('on');
  // slider 0..1000 → log10(x-1) from -10 to 1   (x = r / r_s)
  const xFrom = (v) => 1 + Math.pow(10, -10 + v / 1000 * 11);
  const vFrom = (x) => (Math.log10(x - 1) + 10) / 11 * 1000;
  els.photon.style.left = (vFrom(1.5) / 10) + '%'; els.isco.style.left = (vFrom(3) / 10) + '%';
  function factorAt() { const x = xFrom(+els.slider.value); return 1 / Math.sqrt(1 - 1 / x); }
  function update() {
    const v = +els.slider.value, x = xFrom(v), M = HOLES[st.hole].m * MSUN, rs = 2 * G * M / (C * C);
    const f = 1 / Math.sqrt(1 - 1 / x);
    els.alt.textContent = fmtLen((x - 1) * rs);
    els.factor.textContent = fmtDur(3600 * f);
    const r = x * rs, tidal = 2 * G * M * 2 / (r ** 3) / 9.81;
    const sy = 1 + Math.min(4, Math.log10(1 + tidal) / 1.6);
    els.person.style.transform = `scale(${(1 / Math.sqrt(sy)).toFixed(3)}, ${sy.toFixed(3)})`;
    els.tidal.textContent = tidal < 0.5 ? `Stretch: ${tidal < 0.001 ? '<0.001' : tidal.toFixed(3)} g · you feel fine` : tidal < 10 ? `Stretch: ${tidal.toFixed(1)} g · uncomfortable` : tidal < 1000 ? `Stretch: ${tidal.toFixed(0)} g · fatal` : `Stretch: ${tidal.toExponential(1)} g · spaghettified`;
    bh.setCam(3.1 + (v / 1000) * 24);
  }
  els.slider.addEventListener('input', update);
  els.seven.addEventListener('click', () => {
    const target = 7 * 8766, x = 1 / (1 - 1 / (target * target));
    const to = vFrom(x), from = +els.slider.value, t0 = performance.now();
    (function step(n) { const k = Math.min(1, (n - t0) / 1600), e = 1 - Math.pow(1 - k, 3); els.slider.value = from + (to - from) * e; update(); if (k < 1) requestAnimationFrame(step); })(t0);
  });
  update();
  (function tick(now) {
    requestAnimationFrame(tick);
    const dt = (now - st.last) / 1000; st.last = now;
    if (!st.visible) return;
    st.you += dt; st.earth += dt * factorAt();
    els.you.textContent = fmtClock(st.you); els.earth.textContent = fmtClock(st.earth);
  })(performance.now());
}

/* ---------- M87*: dot matrix → photograph as you scroll ---------- */
export function createM87(canvas) {
  const ctx = canvas.getContext('2d');
  const img = new Image(); img.crossOrigin = 'anonymous';
  img.src = 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4f/Black_hole_-_Messier_87_crop_max_res.jpg/1280px-Black_hole_-_Messier_87_crop_max_res.jpg';
  const sample = document.createElement('canvas'), sctx = sample.getContext('2d', { willReadFrequently: true });
  let ok = false, data = null, p = 0, last = -1, tainted = false;
  let W = 0, H = 0, dpr = 1, photo = null;
  // one offscreen dot layer, re-rendered only when the (integer) cell size changes
  const dots = document.createElement('canvas'); let dotsCell = 0;
  // Size the backing store only when the element actually changes size (not every frame).
  function fit() {
    const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio, 2);
    if (!r.width || (r.width === W && r.height === H && d === dpr)) return false;
    W = r.width; H = r.height; dpr = d;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    dotsCell = 0; photo = null; last = -1; return true;
  }
  new ResizeObserver(() => { if (fit()) draw(); }).observe(canvas);
  // Pre-scale the 1280px photo once to the canvas size so the crossfade is a cheap blit.
  function getPhoto() {
    if (photo) return photo;
    photo = document.createElement('canvas'); photo.width = canvas.width; photo.height = canvas.height;
    photo.getContext('2d').drawImage(img, 0, 0, photo.width, photo.height); return photo;
  }
  // Dots batched into one path per quantised colour (a few dozen fills instead of thousands).
  function layer(cell) {
    if (cell === dotsCell) return dots;
    const c = dots; c.width = canvas.width; c.height = canvas.height;   // resizing also clears it
    const g = c.getContext('2d'); g.scale(dpr, dpr);
    const n = Math.floor(W / cell), buckets = new Map();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const sx = Math.floor((x + 0.5) / n * 200), sy = Math.floor((y + 0.5) / n * 200), i = (sy * 200 + sx) * 4;
      const R = data[i], Gc = data[i + 1], Bc = data[i + 2], l = (R * 0.3 + Gc * 0.59 + Bc * 0.11) / 255;
      if (l < 0.03) continue;
      const key = `rgb(${Math.min(255, R * 1.3) & ~7},${Math.min(255, Gc * 1.3) & ~7},${Bc & ~7})`;
      let path = buckets.get(key); if (!path) buckets.set(key, path = new Path2D());
      const cx = (x + 0.5) * cell, cy = (y + 0.5) * cell, rad = cell * (0.1 + 0.42 * Math.sqrt(l));
      path.moveTo(cx + rad, cy); path.arc(cx, cy, rad, 0, Math.PI * 2);
    }
    buckets.forEach((path, col) => { g.fillStyle = col; g.fill(path); });
    dotsCell = cell; return c;
  }
  img.onload = () => {
    ok = true; sample.width = sample.height = 200; sctx.drawImage(img, 0, 0, 200, 200);
    try { data = sctx.getImageData(0, 0, 200, 200).data; } catch (e) { tainted = true; }
    fit(); last = -1;
  };
  function draw() {
    if (!ok || !W || Math.abs(p - last) < 0.002) return; last = p;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const sharp = clamp((p - 0.55) / 0.35);
    if (data && sharp < 1) {
      // integer cell sizes keep the cache small; the photo crossfade hides the finest steps
      const cell = Math.max(6, Math.round(4 + (1 - clamp(p / 0.55)) * 22));
      ctx.drawImage(layer(cell), 0, 0);
    }
    if (sharp > 0 || tainted) { ctx.globalAlpha = tainted ? 1 : sharp; ctx.drawImage(getPhoto(), 0, 0); ctx.globalAlpha = 1; }
  }
  return { set(v) { p = v; draw(); } };
}
