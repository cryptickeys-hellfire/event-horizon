// Particle morph: one cloud of particles reshapes itself into five objects of increasing density,
// bursting apart between each. Five target shapes are stored as attributes; the shader blends two.
import * as THREE from 'three';

const vert = /* glsl */`
uniform float uMix, uTime, uPx; uniform int uFrom, uTo; uniform mat3 uInv;
attribute vec3 p0, p1, p2, p3, p4, c0, c1, c2, c3, c4; attribute vec3 aRand;
varying vec3 vCol; varying float vA;
vec3 P(int i){ if(i==0) return p0; if(i==1) return p1; if(i==2) return p2; if(i==3) return p3; return p4; }
vec3 C(int i){ if(i==0) return c0; if(i==1) return c1; if(i==2) return c2; if(i==3) return c3; return c4; }
void main(){
  float d = fract(aRand.x * 43.7) * .45;
  float e = clamp((uMix - d) / .55, 0., 1.); e = e * e * (3. - 2. * e);
  vec3 a = P(uFrom), b = P(uTo);
  if (b.z > 40.) b = uInv * vec3(b.xy, 0.);
  if (a.z > 40.) a = uInv * vec3(a.xy, 0.);
  vec3 pos = mix(a, b, e) + aRand * sin(3.14159 * e) * 2.4;
  pos += aRand * .015 * sin(uTime * 2. + aRand.y * 30.);
  vec4 mv = modelViewMatrix * vec4(pos, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * (3.4 + fract(aRand.z * 91.) * 2.4) * (8. / -mv.z);
  vCol = mix(C(uFrom), C(uTo), e);
  vA = 1.;
}`;
const frag = /* glsl */`
varying vec3 vCol; varying float vA;
void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; float k = smoothstep(.5, .0, d); gl_FragColor = vec4(vCol * (k + k * k * 1.2), vA * k); }`;

function rnd(s) { return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
const R = rnd(7);
const gauss = () => (R() + R() + R() - 1.5) / 1.5;
function onSphere(r) { const u = R() * 2 - 1, t = R() * Math.PI * 2, s = Math.sqrt(1 - u * u); return [Math.cos(t) * s * r, u * r, Math.sin(t) * s * r]; }
const nz = (x, y, z) => Math.sin(x * 3.1 + Math.sin(z * 2.3)) * Math.cos(y * 2.7 + x) + Math.sin(z * 4.1 - y * 1.3) * 0.5;

const SHAPES = [
  // Earth
  () => { const p = onSphere(1.45); const land = nz(p[0], p[1], p[2]) > 0.25, ice = Math.abs(p[1]) > 1.3;
    return [p, ice ? [.9, .93, 1] : land ? [.45, .62, .38] : [.12, .32, .85]]; },
  // Sun: glowing sphere + prominences
  () => { if (R() < 0.12) { const p = onSphere(2.05); const k = 1 + R() * 0.55; return [[p[0] * k, p[1] * k, p[2] * k], [1, .45, .1]]; }
    const rr = Math.cbrt(0.35 + R() * 0.65); const p = onSphere(2.0 * rr); return [p, [1, .5 + (1 - rr) * 1.4 + R() * .15, .12 + (1 - rr) * .9]]; },
  // White dwarf: tiny bright core + faint shell
  () => { if (R() < 0.55) { const p = onSphere(0.42); return [p, [.85, .92, 1]]; } const p = onSphere(0.9 + R() * 2.2); return [p, [.25, .35, .6]]; },
  // Neutron star: speck + polar beams + dipole field lines
  () => { const k = R();
    if (k < 0.18) return [onSphere(0.2), [.8, .9, 1]];
    if (k < 0.55) { const s = R() < .5 ? 1 : -1, h = R() * 3.2, r = h * 0.12 * Math.sqrt(R()), a = R() * 6.28; return [[Math.cos(a) * r + h * 0.25 * s, h * s, Math.sin(a) * r], [.55, .75, 1]]; }
    const L = 0.6 + R() * 2, th = R() * Math.PI, ph = Math.floor(R() * 8) / 8 * 6.28, r = L * Math.sin(th) ** 2;
    return [[r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), r * Math.sin(th) * Math.sin(ph)], [.45, .35, 1]]; },
  // Black hole: accretion disk + photon ring, empty middle
  () => { const k = R();
    // photon ring + lensed halo live in screen space (flagged by z = 50, billboarded in the shader)
    if (k < 0.1) { const a = R() * 6.28, r = 1.05 + gauss() * 0.02; return [[Math.cos(a) * r, Math.sin(a) * r, 50], [1, .9, .7]]; }
    if (k < 0.3) { const a = R() * 6.28, r = 1.18 + Math.pow(R(), 2.2) * 1.1; const top = Math.sin(a);
      return [[Math.cos(a) * r * 1.05, top * r * (top > 0 ? 1 : 0.8), 50], r < 1.6 ? [1, .78, .5] : [1, .42, .1]]; }
    const a = R() * 6.28, r = 1.5 + Math.pow(R(), 1.6) * 3.2;
    return [[Math.cos(a) * r, gauss() * 0.04 * r, Math.sin(a) * r], r < 2.2 ? [1, .9, .75] : [1, .45 - (r - 2.2) * .08, .1]]; },
];

export function createMorph(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const dpr = Math.min(devicePixelRatio, 1.75); renderer.setPixelRatio(dpr);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0.4, 11);
  const N = innerWidth < 700 ? 22000 : 42000;
  const geo = new THREE.BufferGeometry();
  const rand = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const p = onSphere(0.6 + R() * 0.8); rand.set(p, i * 3); }
  SHAPES.forEach((fn, s) => {
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const [p, c] = fn(); pos.set(p, i * 3); col.set(c, i * 3); }
    geo.setAttribute('p' + s, new THREE.BufferAttribute(pos, 3)); geo.setAttribute('c' + s, new THREE.BufferAttribute(col, 3));
  });
  geo.setAttribute('position', geo.getAttribute('p0'));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
  const u = { uMix: { value: 0 }, uTime: { value: 0 }, uPx: { value: dpr }, uFrom: { value: 0 }, uTo: { value: 1 }, uInv: { value: new THREE.Matrix3() } };
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.frustumCulled = false;
  const group = new THREE.Group(); group.add(pts); scene.add(group);
  let on = false, prog = 0, mx = 0, my = 0;
  new IntersectionObserver(([e]) => { on = e.isIntersecting; }).observe(canvas);
  addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; });
  function resize() { const r = canvas.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); group.position.x = r.width > 820 ? Math.min(1.6, 1.25 * camera.aspect) : 0; }
  resize(); addEventListener('resize', resize);
  (function frame(now) {
    requestAnimationFrame(frame); if (!on) return;
    const s = Math.min(prog * 4, 3.999), from = Math.floor(s);
    // hold each shape for the first part of its segment, then morph
    const fr = s - from, mix = Math.max(0, (fr - 0.35) / 0.65);
    u.uFrom.value = from; u.uTo.value = Math.min(4, from + 1); u.uMix.value = prog >= 1 ? 1 : mix; u.uTime.value = now / 1000;
    if (prog >= 1) { u.uFrom.value = 3; u.uTo.value = 4; }
    group.rotation.y = now / 9000 + mx * 0.6;
    group.rotation.x = 0.25 + my * 0.3 + (from >= 3 && mix > 0.5 || prog >= .99 ? -0.12 : 0);
    group.updateMatrixWorld(); u.uInv.value.setFromMatrix4(group.matrixWorld).invert();
    renderer.render(scene, camera);
  })(0);
  return { set(p) { prog = p; } };
}
