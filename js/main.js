import { createBlackHole } from './blackhole.js';
import { createSpacetime, MASSES } from './spacetime.js';
import { createMorph } from './morph.js';
import { createRift, createTimeMachine, createM87 } from './sections.js';

const $ = (s) => document.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const progress = (el) => { const r = el.getBoundingClientRect(); return clamp(-r.top / (r.height - innerHeight)); };

/* smooth scroll */
const lenis = window.Lenis ? new window.Lenis({ lerp: 0.09, wheelMultiplier: 0.9 }) : null;
window.lenis = lenis;
if (lenis) { (function raf(t) { lenis.raf(t); requestAnimationFrame(raf); })(0); document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); lenis.scrollTo(a.getAttribute('href'), { duration: 2 }); })); }

/* split headings into masked words */
document.querySelectorAll('h2').forEach((h) => {
  h.classList.add('split');
  h.innerHTML = h.innerHTML.split(/(<br\s*\/?>)/).map((part) => part.startsWith('<br') ? part : part.split(' ').filter(Boolean).map((w) => `<span class="w"><span>${w}</span></span>`).join(' ')).join('');
  h.querySelectorAll('.w > span').forEach((s, i) => { s.style.transitionDelay = i * 0.06 + 's'; });
});
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.3 });
document.querySelectorAll('.split').forEach((el) => io.observe(el));

/* hero black hole: starts as a dot matrix, sharpens after the loader */
const hero = createBlackHole($('#bh'), { scale: 0.42, cam: 26, reveal: 0, cell: 9 });
const lp = $('#loadPct'), lt0 = performance.now();
(function load() {
  const k = Math.min(1, (performance.now() - lt0) / 1500);
  lp.textContent = String(Math.floor(100 * (1 - Math.pow(1 - k, 2)))).padStart(3, '0');
  if (k < 1) return setTimeout(load, 40);
  $('#loader').classList.add('done');
  setTimeout(() => hero.revealTo(1, 3200), 1400);
})();

/* spacetime sandbox */
const picker = $('#masses');
const grid = createSpacetime($('#grid'), {
  stats: (esc, rs) => { $('#wsEsc').textContent = esc; $('#wsRs').textContent = rs; },
  count: (c, lost, lbl) => { $('#wsCount').textContent = c; $('#wsLost').textContent = lost; $('#wsLostLbl').textContent = lbl; },
});
MASSES.forEach((m, i) => { const b = document.createElement('button'); b.textContent = m.name; if (i === 1) b.classList.add('on'); b.onclick = () => { grid.select(i); [...picker.children].forEach((c, k) => c.classList.toggle('on', k === i)); }; picker.append(b); });
$('#wsClear').onclick = () => grid.clear();

/* density morph */
const STAGES = [
  { t: 'Earth', d: '6 × 10²⁴ kg spread across 12,742 km. Mostly rock, water and empty space between atoms.', l: 'Crushed into a black hole it would be', b: '1.8 cm' },
  { t: 'The Sun', d: '333,000 Earths of burning plasma, 1.39 million km across. It holds 99.8% of the Solar System\'s mass.', l: 'As a black hole it would be', b: '5.9 km' },
  { t: 'White dwarf', d: 'What a Sun-like star becomes when it dies: its whole mass crushed into a ball the size of Earth.', l: 'One teaspoon weighs', b: '5 t' },
  { t: 'Neutron star', d: 'A collapsed giant star. 1.4 Suns packed into a city-sized sphere, spinning hundreds of times a second.', l: 'One teaspoon weighs', b: '4 Bn t' },
  { t: 'Black hole', d: 'Squeeze past this point and nothing can stop the collapse. Not even light can climb back out.', l: 'Escape velocity', b: '> c' },
];
const morph = createMorph($('#morph'));
const steps = $('#dSteps');
STAGES.forEach((s, i) => { const li = document.createElement('li'); li.innerHTML = `<span>0${i + 1}</span>${s.t}`; steps.append(li); });
let stage = -1;
function setStage(i) {
  if (i === stage) return; stage = i; const s = STAGES[i], cap = $('#dCaption');
  cap.classList.add('swap');
  setTimeout(() => { cap.innerHTML = `<h3>${s.t}</h3><p>${s.d}</p>`; $('#dBig').innerHTML = `<span>${s.l}</span><b>${s.b}</b>`; cap.classList.remove('swap'); }, 220);
  [...steps.children].forEach((li, k) => li.classList.toggle('on', k === i));
}
setStage(0);

/* rift, time machine, evidence */
const rift = createRift($('#riftCanvas'));
createTimeMachine({ canvas: $('#bh2'), pick: $('#bhPick'), slider: $('#dist'), alt: $('#alt'), factor: $('#factor'), you: $('#cYou'), earth: $('#cEarth'), person: $('#person'), tidal: $('#tidalTxt'), seven: $('#seven'), photon: $('#tickPhoton'), isco: $('#tickIsco') });
const m87 = createM87($('#m87'));

/* scroll-driven updates */
const heroEl = $('#hero'), densEl = $('#density'), riftEl = $('#rift'), seenEl = $('#seen');
(function loop(t) {
  requestAnimationFrame(loop);
  const hp = clamp(scrollY / innerHeight);
  hero.setCam(26 - hp * 12);
  $('#hudDist').textContent = `${(26 - hp * 12).toFixed(1)} rₛ`;
  const dp = progress(densEl), mp = clamp(dp / 0.85);
  morph.set(mp);
  const s = Math.min(mp * 4, 3.999), from = Math.floor(s), fr = s - from;
  setStage(mp >= 0.999 ? 4 : (fr > 0.68 ? Math.min(4, from + 1) : from));
  rift.set(progress(riftEl)); const rr = riftEl.getBoundingClientRect(); if (rr.bottom > 0 && rr.top < innerHeight) rift.draw(t / 1000);
  const sr = seenEl.getBoundingClientRect(); if (sr.top < innerHeight && sr.bottom > 0) m87.set(clamp((innerHeight - sr.top) / (innerHeight * 1.2)));
})(0);
