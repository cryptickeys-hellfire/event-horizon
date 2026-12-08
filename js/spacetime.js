// Spacetime sandbox: a lit, shadowed rubber-sheet of spacetime bent by a central mass.
// Pull back on the fabric and release to slingshot chrome marbles into orbit. They roll in the
// well, dent the sheet, leave light trails and precess (or get swallowed) near compact objects.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { makeGovernor } from './blackhole.js';

const Gc = 6.674e-11, C = 2.998e8;
// m, R: real values for the readouts. D, w: well depth and width. y: where the body hangs.
// GM, k: toy gravity and the relativistic boost near compact objects. hit: collision radius.
export const MASSES = [
  { name: 'Earth', m: 5.97e24, R: 6.371e6, D: 1.4, w: 1.2, y: -0.75, GM: 3, k: 0, hit: 0.62, col: '#4f8cff', lost: 'Crashed' },
  { name: 'Sun', m: 1.989e30, R: 6.96e8, D: 2.5, w: 1.45, y: -1.25, GM: 6, k: 0, hit: 1.0, col: '#ff7a1a', lost: 'Burned up' },
  { name: 'Neutron star', m: 2.78e30, R: 1.2e4, D: 3.0, w: 0.5, y: -0.9, GM: 7, k: 0.35, hit: 0.3, col: '#8f86ff', lost: 'Crushed' },
  { name: 'Black hole', m: 1.989e31, R: 2.95e4, D: 4.2, w: 0.38, y: -0.7, GM: 9, k: 1.1, hit: 0.5, col: '#ff5a14', lost: 'Swallowed' },
];
const fmtLen = (m) => m < 0.1 ? `${(m * 1000).toFixed(1)} mm` : m < 1000 ? `${m.toFixed(1)} m` : `${(m / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} km`;
const fmtV = (v) => v >= C * 0.999 ? 'Faster than light' : v > 1e6 ? `${(v / C * 100).toFixed(0)}% of c` : `${(v / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} km/s`;

const MAXM = 18, TRAIL = 150;
const TINTS = ['#ffffff', '#ffd29a', '#e6a27a', '#cfe0ff', '#ffffff', '#f0c27a'];

function glowTex(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createSpacetime(canvas, ui) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const BG = new THREE.Color('#060609');
  scene.background = BG; scene.fog = new THREE.Fog(BG, 13, 30);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(36, 2, 0.1, 200);
  const look = new THREE.Vector3(0, -0.9, 0);

  /* lights: warm key with soft shadows, cool rim from behind, faint sky fill */
  scene.add(new THREE.HemisphereLight('#9fb4ff', '#120c08', 0.35));
  const key = new THREE.DirectionalLight('#fff1e0', 2.4); key.position.set(-6, 11, 7); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 4; scene.add(key);
  const rim = new THREE.DirectionalLight('#6f8dff', 0.55); rim.position.set(5, 4, -10); scene.add(rim);
  const massLight = new THREE.PointLight('#ff7a1a', 0, 16, 1.4); scene.add(massLight);

  /* stars (unfogged) */
  {
    const n = 1400, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = 70 + Math.random() * 30, s = Math.sqrt(1 - u * u); p.set([Math.cos(a) * s * r, Math.abs(u) * r * 0.9 - 8, Math.sin(a) * s * r], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#c9ccd6', size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 })));
  }

  /* the fabric: displaced in the vertex shader, normals from the height field, glowing grid lines */
  const U = {
    uM: { value: new THREE.Vector4(0, 0, 1.8, 1.6) }, uDents: { value: Array.from({ length: 24 }, () => new THREE.Vector3()) },
    uRip: { value: new THREE.Vector4(0, 0, -99, 0) }, uTime: { value: 0 }, uLine: { value: new THREE.Color('#ff7a1a') }, uDepth: { value: 1.8 },
  };
  const geo = new THREE.PlaneGeometry(40, 40, 220, 220); geo.rotateX(-Math.PI / 2);
  const fabricMat = new THREE.MeshStandardMaterial({ color: '#14151b', roughness: 0.55, metalness: 0.2, envMapIntensity: 0.3 });
  fabricMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = `uniform vec4 uM; uniform vec3 uDents[24]; uniform vec4 uRip; uniform float uTime;
varying vec2 vXZ; varying float vH;
float hgt(vec2 p){
  vec2 d = p - uM.xy; float y = -uM.z * uM.w / sqrt(dot(d, d) + uM.w * uM.w);
  for (int i = 0; i < 24; i++) { vec3 m = uDents[i]; if (m.z <= 0.) continue; vec2 e = p - m.xy; y -= m.z * exp(-dot(e, e) * 22.); }
  float age = uTime - uRip.z;
  if (age > 0. && age < 4.) { float r = length(p - uRip.xy); float f = r - age * 3.4; y += uRip.w * sin(f * 4.5) * exp(-f * f * 1.2) * (1. - age / 4.) / (1. + r * .25); }
  return y;
}
` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec2 p0 = position.xz; float ee = .05;
float h0 = hgt(p0), hx = hgt(p0 + vec2(ee, 0.)), hz = hgt(p0 + vec2(0., ee));
vec3 objectNormal = normalize(vec3(-(hx - h0) / ee, 1., -(hz - h0) / ee));
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position); transformed.y += h0; vXZ = p0; vH = h0;');
    sh.fragmentShader = 'varying vec2 vXZ; varying float vH; uniform vec3 uLine; uniform float uDepth;\n' + sh.fragmentShader
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec2 a = vXZ * 2., wa = fwidth(a), ga = abs(fract(a - .5) - .5) / max(wa, 1e-4);
  float l1 = 1. - min(min(ga.x, ga.y), 1.);
  vec2 b = vXZ * .5, wb = fwidth(b), gb = abs(fract(b - .5) - .5) / max(wb * 1.6, 1e-4);
  float l2 = 1. - min(min(gb.x, gb.y), 1.);
  float fade = 1. - smoothstep(.12, .5, wa.x + wa.y);
  float deep = clamp(-vH / max(uDepth, .1), 0., 1.);
  vec3 lc = mix(vec3(.5, .55, .66), uLine * 1.6, smoothstep(.05, .7, deep));
  totalEmissiveRadiance += lc * (l1 * .16 * fade + l2 * .38) * (.22 + deep * deep * 3.2);
  diffuseColor.rgb += vec3(.05) * l2;
}`);
  };
  const fabric = new THREE.Mesh(geo, fabricMat); fabric.receiveShadow = true; scene.add(fabric);

  /* the central bodies */
  const bodies = [];
  const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
  // Earth
  {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: '#2b5fa8', roughness: 0.75, metalness: 0 });
    loader.load('https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/earth_atmos_2048.jpg', (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; mat.map = t; mat.color.set('#ffffff'); mat.needsUpdate = true; });
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.55, 64, 48), mat); s.castShadow = true; s.rotation.z = 0.41; g.add(s);
    const atm = new THREE.Mesh(new THREE.SphereGeometry(0.62, 48, 32), new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1. - abs(dot(vN, vV)), 2.2); gl_FragColor = vec4(vec3(.35,.6,1.) * f * 1.6, f); }',
    }));
    g.add(atm); g.userData.spin = s; bodies.push(g);
  }
  // Sun
  {
    const g = new THREE.Group();
    const su = { uT: { value: 0 } };
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.95, 64, 48), new THREE.ShaderMaterial({
      uniforms: su,
      vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: `uniform float uT; varying vec3 vP; varying vec3 vN; varying vec3 vV;
float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x), mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x), f.y), mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x), mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x), f.y), f.z); }
void main(){ vec3 p = normalize(vP) * 4.; float v = n(p + uT*.25) * .5 + n(p*2.3 - uT*.4) * .3 + n(p*5.1 + uT) * .2;
  float limb = pow(max(dot(vN, vV), 0.), .45);
  vec3 c = mix(vec3(1.,.28,.03), vec3(1.,.82,.45), smoothstep(.35,.8,v)) * (.9 + v * 1.2) * (.4 + .6*limb);
  gl_FragColor = vec4(c, 1.); }`,
    }));
    g.add(s);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex([[0, 'rgba(255,170,80,.9)'], [0.25, 'rgba(255,110,30,.35)'], [1, 'rgba(255,60,0,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.setScalar(3.6); g.add(glow);
    g.userData.u = su; g.userData.light = ['#ff8a3a', 70]; bodies.push(g);
  }
  // Neutron star (pulsar)
  {
    const g = new THREE.Group();
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.2, 48, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.4, 3.2) }));
    g.add(s);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex([[0, 'rgba(220,225,255,1)'], [0.15, 'rgba(140,140,255,.45)'], [1, 'rgba(80,60,255,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.setScalar(2.6); g.add(glow);
    const beamMat = new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying float vY; void main(){ float t = clamp(vY / 4. + .5, 0., 1.); float a = pow(1. - t, 1.6) * .55; gl_FragColor = vec4(vec3(.65,.7,1.) * a, a); }',
    });
    const beams = new THREE.Group(); beams.rotation.z = 0.5;
    for (const sgn of [1, -1]) { const b = new THREE.Mesh(new THREE.ConeGeometry(0.32, 4, 32, 1, true), beamMat); b.position.y = sgn * 2.1; if (sgn > 0) b.rotation.x = Math.PI; beams.add(b); }
    g.add(beams); g.userData.beams = beams; g.userData.light = ['#8f86ff', 34]; bodies.push(g);
  }
  // Black hole
  {
    const g = new THREE.Group();
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.42, 64, 48), new THREE.MeshBasicMaterial({ color: '#000' })); g.add(s);
    const du = { uT: { value: 0 }, uFlash: { value: 0 } };
    const disk = new THREE.Mesh(new THREE.RingGeometry(0.5, 1.75, 160, 8), new THREE.ShaderMaterial({
      uniforms: du, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float uT; uniform float uFlash; varying vec2 vP;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
void main(){ float r = length(vP), a = atan(vP.y, vP.x); float x = (r - .5) / 1.25;
  float sw = a * 3. + uT * (2.6 / (r*r)) - r * 5.;
  float st = n(vec2(sw, r * 9.)) * .6 + n(vec2(sw * 2.1, r * 21.)) * .4;
  float k = pow(1. - x, 2.4) * smoothstep(0., .06, x) * (.45 + st * .9) * (1. + uFlash * 3.);
  vec3 c = mix(vec3(1.,.25,.04), vec3(1.,.85,.6), pow(1. - x, 3.));
  gl_FragColor = vec4(c * k * 2.4, k); }`,
    }));
    disk.rotation.x = -Math.PI / 2 + 0.16; g.add(disk);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.012, 12, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.8) }));
    g.add(ring); g.userData.ring = ring; g.userData.u = du; g.userData.light = ['#ff6a1a', 26]; bodies.push(g);
  }
  bodies.forEach((b) => { b.visible = false; b.scale.setScalar(0.001); scene.add(b); });

  /* marbles */
  const sphereGeo = new THREE.SphereGeometry(0.12, 32, 24);
  const marbles = [];
  const live = { D: 1.8, w: 1.6 };
  const hgt = (x, z) => -live.D * live.w / Math.sqrt(x * x + z * z + live.w * live.w);
  function makeMarble(x, z, vx, vz, tint) {
    const mat = new THREE.MeshStandardMaterial({ color: tint, metalness: 1, roughness: 0.08, envMapIntensity: 1.4 });
    const mesh = new THREE.Mesh(sphereGeo, mat); mesh.castShadow = true;
    const pos = new Float32Array(TRAIL * 3), col = new Float32Array(TRAIL * 3);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tg.setDrawRange(0, 0);
    const trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    trail.frustumCulled = false;
    scene.add(mesh, trail);
    const m = { x, z, vx, vz, mesh, trail, pos, col, n: 0, tc: new THREE.Color(tint).lerp(new THREE.Color(S().col), 0.55), dead: 0, roll: new THREE.Quaternion() };
    marbles.push(m);
    if (marbles.length > MAXM) kill(marbles[0], false);
    return m;
  }
  function kill(m, lost) {
    scene.remove(m.mesh, m.trail); m.mesh.material.dispose(); m.trail.geometry.dispose(); m.trail.material.dispose();
    marbles.splice(marbles.indexOf(m), 1);
    if (lost) { stats.lost++; U.uRip.value.set(m.x, m.z, U.uTime.value, 0.12); flash = 1; }
    ui.count(marbles.length, stats.lost, S().lost);
  }

  /* physics */
  const accel = (x, z, out) => {
    const s = S(), r2 = x * x + z * z + 0.04, r = Math.sqrt(r2), f = -s.GM / r2 * (1 + s.k / r2) / r;
    out[0] = f * x; out[1] = f * z; return r;
  };
  const acc = [0, 0];
  function step(m, dt) {
    accel(m.x, m.z, acc); m.vx += acc[0] * dt; m.vz += acc[1] * dt;
    m.x += m.vx * dt; m.z += m.vz * dt;
    return Math.hypot(m.x, m.z);
  }

  /* state */
  let sel = 1, flash = 0;
  const S = () => MASSES[sel];
  const stats = { lost: 0 };
  function select(i) {
    sel = i; const s = MASSES[i];
    U.uLine.value.set(s.col);
    bodies.forEach((b, k) => { if (k === i) b.visible = true; });
    const [lc, li] = bodies[i].userData.light || ['#000', 0]; massLight.color.set(lc); massLight.userData.target = li;
    const esc = Math.sqrt(2 * Gc * s.m / s.R), rs = 2 * Gc * s.m / (C * C);
    ui.stats(fmtV(esc), i === 3 ? `${fmtLen(rs)} (already is)` : fmtLen(rs));
    stats.lost = 0; ui.count(marbles.length, 0, s.lost);
  }

  function seed() {
    [[3.1, 0.2, 0], [4.6, 1.8, 1], [6.2, 3.6, 2]].forEach(([r, a, t]) => {
      const s = S(), v = Math.sqrt(s.GM * (1 + s.k / (r * r)) / r) * 0.97;
      makeMarble(Math.cos(a) * r, Math.sin(a) * r, -Math.sin(a) * v, Math.cos(a) * v, TINTS[t]);
    });
    ui.count(marbles.length, stats.lost, S().lost);
  }

  /* picking on the height field */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    let t0 = 0, t = 0;
    for (let i = 0; i < 240; i++) {
      t += 0.12; const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y < hgt(x, z)) { for (let j = 0; j < 10; j++) { const tm = (t0 + t) / 2, ym = o.y + d.y * tm; if (ym < hgt(o.x + d.x * tm, o.z + d.z * tm)) t = tm; else t0 = tm; } return { x: o.x + d.x * t, z: o.z + d.z * t }; }
      t0 = t;
    }
    return null;
  }
  function pickPlane(e, y) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction; if (Math.abs(d.y) < 1e-4) return null;
    const t = (y - o.y) / d.y; return t > 0 ? { x: o.x + d.x * t, z: o.z + d.z * t } : null;
  }

  /* slingshot UI */
  const ghost = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({ color: '#fff', metalness: 1, roughness: 0.08, transparent: true, opacity: 0.85 }));
  ghost.visible = false; ghost.castShadow = true; scene.add(ghost);
  const bandGeo = new THREE.BufferGeometry(); bandGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const band = new THREE.Line(bandGeo, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 })); band.visible = false; band.frustumCulled = false; scene.add(band);
  const PREV = 90, prevGeo = new THREE.BufferGeometry(); prevGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PREV * 3), 3));
  const preview = new THREE.Points(prevGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 3, sizeAttenuation: false, transparent: true, opacity: 0.75, depthWrite: false }));
  preview.visible = false; preview.frustumCulled = false; scene.add(preview);
  let drag = null, tintI = 3;
  const launchV = () => { let vx = (drag.sx - drag.cx) * 1.35, vz = (drag.sz - drag.cz) * 1.35; const l = Math.hypot(vx, vz); if (l > 6) { vx *= 6 / l; vz *= 6 / l; } return [vx, vz]; };
  function updatePreview() {
    const [vx, vz] = launchV(), p = prevGeo.attributes.position.array, s = S();
    const m = { x: drag.sx, z: drag.sz, vx, vz }; let n = 0;
    for (let i = 0; i < PREV * 6 && n < PREV; i++) {
      const r = step(m, 1 / 120); if (r < s.hit || r > 16) break;
      if (i % 6 === 0) { p.set([m.x, hgt(m.x, m.z) + 0.05, m.z], n * 3); n++; }
    }
    prevGeo.setDrawRange(0, n); prevGeo.attributes.position.needsUpdate = true;
    const b = bandGeo.attributes.position.array; b.set([drag.sx, hgt(drag.sx, drag.sz) + 0.12, drag.sz, drag.cx, hgt(drag.sx, drag.sz) + 0.12, drag.cz]); bandGeo.attributes.position.needsUpdate = true;
  }
  canvas.addEventListener('pointerdown', (e) => {
    const h = pick(e); if (!h || Math.hypot(h.x, h.z) < S().hit + 0.35) return;
    drag = { sx: h.x, sz: h.z, cx: h.x, cz: h.z, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId); canvas.classList.add('pulling');
    ghost.position.set(h.x, hgt(h.x, h.z) + 0.12, h.z); ghost.visible = band.visible = preview.visible = true; updatePreview();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return; const p = pickPlane(e, hgt(drag.sx, drag.sz)); if (!p) return;
    drag.cx = p.x; drag.cz = p.z; updatePreview();
  });
  const release = () => {
    if (!drag) return; const [vx, vz] = launchV();
    if (Math.hypot(vx, vz) > 0.15) makeMarble(drag.sx, drag.sz, vx, vz, TINTS[tintI++ % TINTS.length]);
    ui.count(marbles.length, stats.lost, S().lost);
    drag = null; ghost.visible = band.visible = preview.visible = false; canvas.classList.remove('pulling');
  };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);

  /* camera follows the pointer a little */
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom) { tilt.tx = tilt.ty = 0; return; }
    tilt.tx = ((e.clientX - r.left) / r.width - 0.5) * 2; tilt.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
  }, { passive: true });

  /* post: bloom */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.6, 0.86); composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let W = 0, H = 0;
  function resize() {
    const r = canvas.getBoundingClientRect(); W = Math.max(1, r.width | 0); H = Math.max(1, r.height | 0);
    renderer.setSize(W, H, false); composer.setSize(W, H); composer.setPixelRatio(renderer.getPixelRatio());
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas); resize();
  let visible = false; new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  // adaptive quality: step down resolution, then bloom, then shadow quality on slow machines
  let level = 0;
  const gov = makeGovernor({
    down() {
      level++;
      if (level === 1 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); resize(); return true; }
      if (level <= 2) { bloom.enabled = false; return true; }
      if (level === 3) { key.shadow.mapSize.set(1024, 1024); key.shadow.map?.dispose(); key.shadow.map = null; return true; }
      if (level === 4) { renderer.setPixelRatio(0.75); resize(); return true; }
      return false;
    },
    up() { return false; },
  });

  select(1); bodies[1].scale.setScalar(1); seed();

  /* loop */
  const clock = new THREE.Clock(); const axis = new THREE.Vector3(), q = new THREE.Quaternion();
  (function loop() {
    requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 1 / 30);
    if (!visible) { gov.reset(); return; }
    gov.tick(performance.now());
    const t = (U.uTime.value += dt), s = S();

    // morph the well toward the selected mass
    const e = 1 - Math.exp(-dt * 3.2);
    live.D += (s.D - live.D) * e; live.w += (s.w - live.w) * e;
    U.uM.value.z = live.D; U.uM.value.w = live.w; U.uDepth.value = live.D;
    bodies.forEach((b, k) => {
      const target = k === sel ? 1 : 0, sc = b.scale.x + (target - b.scale.x) * (1 - Math.exp(-dt * 6));
      b.scale.setScalar(Math.max(sc, 0.001)); if (target === 0 && sc < 0.01) b.visible = false;
      b.position.y = MASSES[k].y + Math.sin(t * 1.3) * 0.03;
    });
    massLight.position.set(0, s.y + 0.3, 0); massLight.intensity += ((massLight.userData.target || 0) * (1 + flash * 2) - massLight.intensity) * e;
    bodies[0].userData.spin.rotation.y += dt * 0.25;
    bodies[1].userData.u.uT.value = t;
    bodies[2].userData.beams.rotation.y += dt * 5;
    bodies[3].userData.u.uT.value = t; bodies[3].userData.u.uFlash.value = flash;
    bodies[3].userData.ring.lookAt(camera.position);
    flash = Math.max(0, flash - dt * 1.8);

    // marbles
    for (let i = marbles.length - 1; i >= 0; i--) {
      const m = marbles[i]; let r = 0, gone = false;
      for (let k = 0; k < 6; k++) { r = step(m, dt / 6); if (r < s.hit) { gone = true; break; } }
      if (gone) { kill(m, true); continue; }
      if (r > 19) { kill(m, false); continue; }
      const y = hgt(m.x, m.z) + 0.12;
      const vx = m.vx, vz = m.vz, sp = Math.hypot(vx, vz);
      if (sp > 1e-4) { axis.set(vz, 0, -vx).normalize(); q.setFromAxisAngle(axis, sp * dt / 0.12); m.mesh.quaternion.premultiply(q); }
      m.mesh.position.set(m.x, y, m.z);
      // trail
      m.pos.copyWithin(3, 0, (TRAIL - 1) * 3); m.pos[0] = m.x; m.pos[1] = y - 0.06; m.pos[2] = m.z; m.n = Math.min(TRAIL, m.n + 1);
      for (let j = 0; j < m.n; j++) { const a = Math.pow(1 - j / TRAIL, 1.6) * 0.9; m.col[j * 3] = m.tc.r * a; m.col[j * 3 + 1] = m.tc.g * a; m.col[j * 3 + 2] = m.tc.b * a; }
      m.trail.geometry.setDrawRange(0, m.n); m.trail.geometry.attributes.position.needsUpdate = true; m.trail.geometry.attributes.color.needsUpdate = true;
    }
    for (let i = 0; i < 24; i++) { const m = marbles[i]; if (m) U.uDents.value[i].set(m.x, m.z, 0.05); else U.uDents.value[i].z = 0; }
    if (drag) U.uDents.value[23].set(drag.sx, drag.sz, 0.05);

    // camera
    tilt.x += (tilt.tx - tilt.x) * e * 0.6; tilt.y += (tilt.ty - tilt.y) * e * 0.6;
    const asp = camera.aspect, R = 13.5 * Math.max(1, 1.5 / asp) ** 0.8, az = tilt.x * 0.22 + Math.sin(t * 0.07) * 0.08, el = 0.74 - tilt.y * 0.08;
    camera.position.set(Math.sin(az) * Math.cos(el) * R, Math.sin(el) * R + look.y, Math.cos(az) * Math.cos(el) * R);
    camera.lookAt(look); scene.fog.near = R - 1.5; scene.fog.far = R + 16;

    composer.render();
  })();

  return {
    select,
    clear() { while (marbles.length) kill(marbles[0], false); stats.lost = 0; ui.count(0, 0, S().lost); },
    seed,
  };
}
