// Real-time Schwarzschild black hole renderer.
// Light rays are integrated through curved spacetime (photon geodesic: a = -1.5 h² r / |r|⁵, units of r_s = 1),
// so the accretion disk is gravitationally lensed into the familiar halo.
// Two passes: (1) the ray-traced scene is rendered once into a low-res target, (2) a cheap composite pass
// shows it either as a "dot matrix" (sampled at cell centres) or sharp, blended by uReveal / cursor proximity.
import * as THREE from 'three';

const sceneFrag = /* glsl */`
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform vec2 uMouse; uniform float uCam; uniform float uWarm;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a*noise(p); p *= 2.03; a *= .5; } return s; }

vec3 sky(vec3 d){
  vec2 uv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1., 1.)));
  vec3 col = vec3(0.);
  for (int l = 0; l < 2; l++){
    float sc = l == 0 ? 220. : 80.;
    vec2 g = uv * sc / 3.14159; vec2 id = floor(g); vec2 f = fract(g) - .5;
    float h = hash(id + float(l) * 17.3);
    if (h > .982){
      vec2 o = vec2(hash(id + 3.1), hash(id + 7.7)) - .5;
      float dd = length(f - o * .6);
      vec3 tint = mix(vec3(1., .82, .65), vec3(.7, .82, 1.), hash(id + 1.3));
      col += tint * smoothstep(.12, 0., dd) * (h - .982) * 70.;
    }
  }
  float n = noise(uv * 3. + 4.) * .6 + noise(uv * 7.) * .4;
  col += vec3(.10, .06, .09) * n * n * n * 1.4;
  return col;
}

vec3 disk(vec3 p, vec3 v){
  float r = length(p.xz);
  float a = atan(p.z, p.x);
  float spin = uTime * 1.6 / (r * sqrt(r));
  float n = fbm(vec2(r * 1.6, (a + spin) * 2.)) * .65 + noise(vec2(r * 9., (a + spin) * 12.)) * .35;
  float t = clamp((10.5 - r) / 8., 0., 1.);
  vec3 hot = vec3(1., .93, .82), warm = vec3(1., .5, .16), cool = vec3(.45, .08, .02);
  vec3 c = mix(cool, mix(warm, hot, t * t), t);
  c = mix(c, c.zyx * vec3(.9, 1., 1.3), 1. - uWarm);
  float edge = smoothstep(2.6, 3.3, r) * smoothstep(12., 7., r);
  vec3 tang = normalize(vec3(-p.z, 0., p.x));
  float dop = 1. + .75 * dot(tang, -normalize(v));
  return c * edge * (.25 + 1.6 * n * n) * dop * dop * 1.25;
}

void main(){
  vec2 uv = (gl_FragCoord.xy - .5 * uRes) / min(uRes.x * 1.15, uRes.y);
  float yaw = uMouse.x * .35 + uTime * .015;
  float pitch = .09 + uMouse.y * .07;
  vec3 ro = vec3(sin(yaw) * cos(pitch), sin(pitch), -cos(yaw) * cos(pitch)) * uCam;
  vec3 fw = normalize(-ro), rt = normalize(cross(vec3(0, 1, 0), fw)), up = cross(fw, rt);
  vec3 v = normalize(fw * 1.5 + uv.x * rt + uv.y * up);
  vec3 p = ro;
  vec3 hv = cross(p, v); float h2 = dot(hv, hv);
  // record up to 3 disk crossings, shade after the loop (keeps the loop body tiny)
  vec3 q0 = vec3(0.), q1 = vec3(0.), q2 = vec3(0.), v0 = vec3(0.), v1 = vec3(0.), v2 = vec3(0.);
  int hits = 0; float alive = 1.;
  float rmax = uCam * 1.4 + 20.;
  for (int i = 0; i < 140; i++){
    float r2 = dot(p, p); float r = sqrt(r2);
    float dt = clamp(.11 * r - .05, .03, 1.6);
    v += (-1.5 * h2 / (r2 * r2 * r)) * p * dt;
    vec3 pn = p + v * dt;
    if (p.y * pn.y < 0.){
      vec3 q = mix(p, pn, p.y / (p.y - pn.y));
      float rq = length(q.xz);
      if (rq > 2.6 && rq < 12.){
        if (hits == 0){ q0 = q; v0 = v; } else if (hits == 1){ q1 = q; v1 = v; } else if (hits == 2){ q2 = q; v2 = v; }
        hits++;
      }
    }
    p = pn;
    if (r < 1.) { alive = 0.; break; }
    if (r > rmax && dot(p, v) > 0.) break;
  }
  vec3 col = vec3(0.); float tr = 1.;
  if (hits > 0){ col += disk(q0, v0); tr = .3; }
  if (hits > 1){ col += disk(q1, v1) * tr; tr *= .3; }
  if (hits > 2){ col += disk(q2, v2) * tr; tr *= .3; }
  col += sky(normalize(v)) * tr * alive;
  col = 1. - exp(-col * 1.35);
  gl_FragColor = vec4(pow(col, vec3(.92)), 1.);
}`;

const compFrag = /* glsl */`
precision highp float;
uniform sampler2D uTex; uniform vec2 uRes; uniform float uReveal; uniform vec2 uCursor; uniform float uCursorOn;
uniform float uCell; uniform float uTime;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
void main(){
  vec2 frag = gl_FragCoord.xy;
  float cell = uCell;
  vec2 cc = (floor(frag / cell) + .5) * cell;
  float dc = length(frag - uCursor) / uRes.y;
  float m = clamp(uReveal + smoothstep(.22, .02, dc) * uCursorOn, 0., 1.);
  vec3 sharp = texture2D(uTex, frag / uRes).rgb;
  // cheap glow + anamorphic streak: bright parts of the disk bleed into the lens
  vec2 px = 1. / uRes; vec3 glow = vec3(0.);
  for (int i = 0; i < 12; i++){
    float a = float(i) * .5236 + .26;
    for (int j = 1; j <= 2; j++){
      vec3 s = texture2D(uTex, (frag + vec2(cos(a), sin(a)) * float(j) * uRes.y * .022) * px).rgb;
      glow += max(s - .55, 0.) / float(j);
    }
  }
  sharp += glow * .09;
  vec3 c = sharp;
  if (m < .995){
    vec3 cd = texture2D(uTex, cc / uRes).rgb;
    float lum = dot(cd, vec3(.3, .59, .11));
    float rr = length(frag - cc) / cell;
    float rad = .14 + .34 * sqrt(clamp(lum * 1.4, 0., 1.));
    vec3 dots = (cd + lum * .4) * smoothstep(rad, rad - .12, rr) * 1.5 + vec3(.025) * smoothstep(.12, .05, rr);
    c = mix(dots, sharp, m);
  }
  vec2 q = frag / uRes;
  c *= .55 + .45 * pow(16. * q.x * q.y * (1. - q.x) * (1. - q.y), .25);
  c += (hash(frag + fract(uTime)) - .5) * .025;
  gl_FragColor = vec4(c, 1.);
}`;

const vert = 'void main(){gl_Position=vec4(position,1.);}';

// Frame-time governor shared by the heavy renderers. Averages 45 frames; below ~48 fps it asks the
// renderer to step down, comfortably above 58 fps for a while it may step back up. Deltas over
// 100 ms (background tab, throttled preview, scroll jank) are ignored so they never trigger a drop.
export function makeGovernor({ down, up }) {
  let last = 0, sum = 0, n = 0, good = 0, cool = 0;
  return {
    reset() { last = 0; sum = n = 0; },
    tick(now) {
      const dt = last ? now - last : 0; last = now;
      if (!dt || dt > 100 || document.hidden) return;
      sum += dt; n++;
      if (n < 45) return;
      const avg = sum / n; sum = n = 0;
      if (cool > 0) { cool--; return; }
      if (avg > 21) { good = 0; if (down()) cool = 1; }
      else if (avg < 17.2) { if (++good >= 6) { good = 0; if (up()) cool = 2; } }
      else good = 0;
    },
  };
}

export function createBlackHole(canvas, { scale = 0.4, cam = 26, cell = 10, reveal = 1 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.PlaneGeometry(2, 2);
  const rt = new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const su = { uRes: { value: new THREE.Vector2() }, uTime: { value: 0 }, uMouse: { value: new THREE.Vector2() }, uCam: { value: cam }, uWarm: { value: 1 } };
  const u = {
    uTex: { value: rt.texture }, uRes: { value: new THREE.Vector2() }, uTime: su.uTime, uReveal: { value: reveal },
    uCursor: { value: new THREE.Vector2(-999, -999) }, uCursorOn: { value: 0 }, uCell: { value: cell },
    uCam: su.uCam, uWarm: su.uWarm, uMouse: su.uMouse,
  };
  const sScene = new THREE.Scene(); sScene.add(new THREE.Mesh(quad, new THREE.ShaderMaterial({ fragmentShader: sceneFrag, vertexShader: vert, uniforms: su, depthTest: false })));
  const cScene = new THREE.Scene(); cScene.add(new THREE.Mesh(quad, new THREE.ShaderMaterial({ fragmentShader: compFrag, vertexShader: vert, uniforms: u, depthTest: false })));
  const st = { scale, active: true, mx: 0, my: 0, tmx: 0, tmy: 0, cam, tcam: cam, t0: performance.now(), cursorOn: 0, tCursorOn: 0, pr: 1 };
  function resize() {
    const r = canvas.getBoundingClientRect();
    st.pr = renderer.getPixelRatio();
    renderer.setSize(Math.max(2, r.width), Math.max(2, r.height), false);
    const W = Math.round(Math.max(2, r.width) * st.pr), H = Math.round(Math.max(2, r.height) * st.pr);
    u.uRes.value.set(W, H);
    const sw = Math.max(2, Math.round(r.width * st.scale)), sh = Math.max(2, Math.round(r.height * st.scale));
    rt.setSize(sw, sh); su.uRes.value.set(sw, sh);
    u.uCell.value = Math.max(5, cell * st.pr);
  }
  resize(); addEventListener('resize', resize);
  addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom) { st.tCursorOn = 0; return; }
    st.tmx = (e.clientX - r.left) / r.width * 2 - 1; st.tmy = (e.clientY - r.top) / r.height * 2 - 1;
    u.uCursor.value.set((e.clientX - r.left) * st.pr, (r.height - (e.clientY - r.top)) * st.pr);
    st.tCursorOn = 1;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { st.tCursorOn = 0; });
  const io = new IntersectionObserver(([e]) => { st.active = e.isIntersecting; }); io.observe(canvas);
  // adaptive quality: watch real frame times and trade ray-march resolution for smoothness
  const gov = makeGovernor({
    down() { if (st.scale <= 0.2 && st.pr <= 1) return false; if (st.pr > 1) renderer.setPixelRatio(1); else st.scale = Math.max(0.2, st.scale * 0.8); resize(); return true; },
    up() { if (st.scale >= scale) return false; st.scale = Math.min(scale, st.scale * 1.12); resize(); return true; },
  });
  function frame(now) {
    requestAnimationFrame(frame);
    if (!st.active) { gov.reset(); return; }
    gov.tick(now);
    st.mx += (st.tmx - st.mx) * 0.04; st.my += (st.tmy - st.my) * 0.04;
    st.cam += (st.tcam - st.cam) * 0.08;
    st.cursorOn += (st.tCursorOn - st.cursorOn) * 0.08;
    su.uMouse.value.set(st.mx, st.my); su.uCam.value = st.cam; u.uCursorOn.value = st.cursorOn;
    su.uTime.value = (now - st.t0) / 1000;
    renderer.setRenderTarget(rt); renderer.render(sScene, camera);
    renderer.setRenderTarget(null); renderer.render(cScene, camera);
  }
  requestAnimationFrame(frame);
  return {
    u, st, resize,
    setCam(d) { st.tcam = d; },
    revealTo(v, ms = 2400) { const from = u.uReveal.value, t0 = performance.now(); (function step(n) { const k = Math.min(1, (n - t0) / ms), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; u.uReveal.value = from + (v - from) * e; if (k < 1) requestAnimationFrame(step); })(t0); },
  };
}
