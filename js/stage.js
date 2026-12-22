// Renderer, camera, light, background and the patient on the chair.
import * as T from '../vendor/three.min.js';
import { Skin, MAX_MARKS, MAX_PRESS } from './skin.js';
import { Character } from './character.js';
import { Face, shared, person } from './model.js';
import { Noodles, Beads, Particles } from './fx.js';
import { clamp, damp } from './util.js';

const DIR = new URL('../assets/face/', import.meta.url).href;

/** Studio light as an environment map, built from a few glowing panels. */
function studioEnv(renderer) {
  const s = new T.Scene(), add = (c, i, w, h, x, y, z) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new T.Mesh(new T.SphereGeometry(20, 24, 16), new T.MeshBasicMaterial({ color: new T.Color('#5d8480').multiplyScalar(0.55), side: T.BackSide })));
  add('#fff3e2', 9, 6, 6, -7, 7, 8); add('#ffffff', 5, 2, 8, 9, 2, 6); add('#ffd9c0', 2.2, 12, 5, 0, -9, 4); add('#bfeee6', 4, 8, 6, 6, 5, -9); add('#ffffff', 5, 7, 2, 1, 10, 2);
  const g = new T.PMREMGenerator(renderer), t = g.fromScene(s, 0.02).texture; g.dispose(); return t;
}

function backdrop() {
  const u = { uT: { value: 0 }, uFever: { value: 0 }, uAsp: { value: 1 }, uPulse: { value: 0 } };
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: u,
    vertexShader: 'varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,1.0,1.0); }',
    fragmentShader: `varying vec2 v; uniform float uT,uFever,uAsp,uPulse;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
      void main(){
        vec2 p=v*vec2(uAsp,1.0); float r=length(p-vec2(0.0,.05));
        vec3 a=vec3(.047,.235,.227), b=vec3(.125,.478,.447), c=vec3(.30,.70,.63);
        vec3 col=mix(c,b,smoothstep(.1,1.05,r)); col=mix(col,a,smoothstep(.8,2.1,r));
        // out-of-focus clinic tiles
        vec2 q=p*2.6+vec2(0.0,.2); q.x+=step(1.0,mod(q.y,2.0))*.5; vec2 f=abs(fract(q)-.5); float grout=smoothstep(.36,.5,max(f.x,f.y));
        col*=1.0-.10*grout; col+=(h(floor(q))-.5)*.030;
        // lamp bokeh
        for(int i=0;i<9;i++){ float k=float(i); vec2 o=vec2((h(vec2(k,1.0))*2.0-1.0)*max(uAsp,.7),h(vec2(k,2.0))*2.0-1.0)+vec2(sin(uT*.13+k),cos(uT*.11+k*1.7))*.07; float R=.09+.15*h(vec2(k,3.0)); float d=length(p-o); col+=vec3(1.0,.93,.74)*smoothstep(R,R*.86,d)*(.035+.045*h(vec2(k,4.0)))*(.7+.3*smoothstep(R*.5,R,d)); }
        // locked-in rays
        float an=atan(p.y-.05,p.x); float ray=smoothstep(-.12,.12,sin(an*11.0+uT*1.6));
        vec3 hot=mix(vec3(.93,.30,.22),vec3(1.0,.66,.20),ray); hot=mix(vec3(1.0,.86,.45),hot,smoothstep(.15,1.3,r));
        col=mix(col,hot,uFever*.94); col+=uPulse*.12*vec3(1.0,.9,.6);
        col+=(h(gl_FragCoord.xy*.013)-.5)*.008;
        gl_FragColor=vec4(col,1.0); }` }));
  m.renderOrder = -10; m.frustumCulled = false; m.userData.u = u; return m;
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.0; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    this.dpr = Math.min(2, window.devicePixelRatio || 1); this.slow = 0;
    const s = this.scene = new T.Scene(); s.environment = studioEnv(r); s.environmentIntensity = 0.5;
    this.cam = new T.PerspectiveCamera(26, 1, 0.5, 40);
    const key = this.key = new T.DirectionalLight('#fff1e2', 2.35); key.position.set(-3.6, 3.5, 4.4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 4; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.04;
    Object.assign(key.shadow.camera, { left: -2.8, right: 2.8, top: 2.2, bottom: -4.2, near: 0.5, far: 15 }); s.add(key);
    const rim = new T.DirectionalLight('#bfeee6', 0.75); rim.position.set(4, 1.5, -2.5); s.add(rim);
    const rim2 = new T.DirectionalLight('#ffc9a0', 0.7); rim2.position.set(-4.5, 0.4, -1.6); s.add(rim2);
    this.bg = backdrop(); s.add(this.bg);
    this.root = new T.Group(); s.add(this.root);
    this.skin = new Skin(Math.min(8, r.capabilities.getMaxAnisotropy())); this.noodles = new Noodles(this.root); this.parts = new Particles(this.root);
    this.plugs = new Beads(this.root, 70, { roughness: 0.3 });
    this.heads = new Beads(this.root, 60, { roughness: 0.16, emissive: '#6b4a10', emissiveIntensity: 0.35 });
    this.view = { yaw: 0, pitch: 0, tyaw: 0, tpitch: 0, zoom: 1, tzoom: 1, shiftX: 0, tshiftX: 0, shiftY: 0, tshiftY: 0 };
    this.shake = 0; this.fever = 0; this.feverOn = false; this.pulse = 0; this.clean = 0; this.cleanT = 0; this.time = 0; this.turn = 0; this.nudge = new T.Vector2();
    this.cache = new Map(); this.char = null; this.face = null; this.wantKey = null; this.jobs = new Map();
    try { this.worker = new Worker(new URL('./face-worker.js', import.meta.url), { type: 'module' }); this.worker.onmessage = ({ data: m }) => { const j = this.jobs.get(m.key); this.jobs.delete(m.key); m.error ? j?.no(new Error(m.error)) : j?.ok(m.d); }; this.worker.onerror = () => { this.worker = null; for (const j of this.jobs.values()) j.local(); this.jobs.clear(); }; } catch { this.worker = null; }
    addEventListener('resize', () => this.resize()); this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false);
    this.cam.aspect = w / h; const t = Math.tan((this.cam.fov * Math.PI) / 360);
    // keep the working area (brows to chin, cheek to cheek) in frame
    this.dist = Math.max(1.02 / t, 0.86 / (t * this.cam.aspect)) + 0.7; this.cam.updateProjectionMatrix(); this.bg.userData.u.uAsp.value = w / h;
  }
  job(id) { return new Promise((ok, no) => { const local = () => (id ? person(DIR, id) : shared(DIR)).then(ok, no); if (!this.worker) return local(); const key = id + ':' + Math.random(); this.jobs.set(key, { ok, no, local }); this.worker.postMessage({ key, dir: DIR, id }); }); }
  /** Loads and refines a head off the main thread. */
  prepare(patient) {
    const key = patient.id; if (this.cache.has(key)) return this.cache.get(key);
    if (this.cache.size > 4) { const old = [...this.cache.keys()].find((k) => k !== this.wantKey && k !== key); this.cache.delete(old); }
    this.base ||= this.job(null); const p = Promise.all([this.job(key), this.base, this.skin.ready]).then(([d, base]) => ({ d, base })); p.catch(() => this.cache.delete(key)); this.cache.set(key, p); return p;
  }
  async setPatient(patient, spin = true) {
    if (this.char?.p === patient) { this.wantKey = patient.id; return; } this.wantKey = patient.id;
    const { d, base } = await this.prepare(patient); if (this.wantKey !== patient.id || this.char?.p === patient) return;
    const old = this.char; this.skin.set(patient); this.face = new Face(patient, d);
    this.char = new Character(patient, this.face, d, base, this.skin); this.root.add(this.char.group);
    if (old) { this.root.remove(old.group); old.dispose(); }
    if (spin && old) this.turn = 1; this.clean = 0;
  }
  /** Displacement of the skin at a head-space point, mirrors the vertex shader. */
  heightAt(p) {
    const u = this.skin.u; let h = 0;
    for (let i = 0; i < MAX_PRESS; i++) { const f = u.uForce.value[i]; if (f < 0.004) continue; const c = u.uPress.value[i], a = u.uAxis.value[i], g = (s, R) => { const x = p.x - c.x - a.x * s, y = p.y - c.y - a.y * s, z = p.z - c.z - a.z * s; return Math.exp((-2 * (x * x + y * y + z * z)) / (R * R)); }; h += f * (0.036 * g(0, 0.1) - 0.05 * (g(1, 0.115) + g(-1, 0.115))); }
    return h;
  }
  setPress(i, p, axis, f) { const u = this.skin.u; if (p) { u.uPress.value[i].copy(p); u.uAxis.value[i].copy(axis); } u.uForce.value[i] = f; }
  /** marks: [{pos,R,h,red,white}] */
  setMarks(list) { const n = Math.min(MAX_MARKS, list.length), a = this.skin.marks; for (let i = 0; i < n; i++) { const m = list[i], o = i * 4, q = (MAX_MARKS + i) * 4; a[o] = m.pos.x; a[o + 1] = m.pos.y; a[o + 2] = m.pos.z; a[o + 3] = m.R; a[q] = m.h; a[q + 1] = m.red; a[q + 2] = m.white || 0; } this.skin.u.uMarkN.value = n; this.skin.markTex.needsUpdate = true; }
  /** Screen point -> {pos, n} on the skin in head space, or null. */
  pick(cx, cy) {
    if (!this.face) return null; const o = new T.Vector3(), d = new T.Vector3((cx / innerWidth) * 2 - 1, 1 - (cy / innerHeight) * 2, 0.5).unproject(this.cam);
    o.copy(this.cam.position); d.sub(o).normalize(); const inv = new T.Matrix4().copy(this.root.matrixWorld).invert(); o.applyMatrix4(inv); d.transformDirection(inv);
    const h = this.face.raycast(o.toArray(), d.toArray()); if (!h) return null; const n = this.face.normal(h[0], h[1]); return { pos: new T.Vector3(...h), n: new T.Vector3(...n) };
  }
  toScreen(p) { const v = p.clone().applyMatrix4(this.root.matrixWorld).project(this.cam); return [(v.x * 0.5 + 0.5) * innerWidth, (0.5 - v.y * 0.5) * innerHeight]; }
  right() { return new T.Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion).applyQuaternion(this.root.quaternion.clone().invert()); }
  update(dt, look) {
    this.time += dt; const v = this.view, t = this.time;
    for (const [a, b] of [['yaw', 'tyaw'], ['pitch', 'tpitch'], ['zoom', 'tzoom'], ['shiftX', 'tshiftX'], ['shiftY', 'tshiftY']]) v[a] = damp(v[a], v[b], 4, dt);
    this.shake = damp(this.shake, 0, 9, dt); this.fever = damp(this.fever, this.feverOn ? 1 : 0, 5, dt); this.pulse = damp(this.pulse, 0, 6, dt); this.clean = damp(this.clean, this.cleanT, 3, dt); this.turn = damp(this.turn, 0, 5, dt);
    this.skin.u.uClean.value = this.clean; this.skin.u.uGlow.value = this.fever * 0.9;
    const R = this.root; R.rotation.set(Math.sin(t * 0.7) * 0.008 + this.nudge.y, Math.sin(t * 0.5) * 0.014 + this.nudge.x + this.turn * this.turn * 5.2, Math.sin(t * 0.43) * 0.006); R.position.y = Math.sin(t * 1.15) * 0.008 - this.turn * 0.4; this.nudge.multiplyScalar(Math.exp(-8 * dt));
    const d = this.dist * v.zoom, c = this.cam, j = this.shake * 0.035;
    c.position.set(Math.sin(v.yaw) * d + (Math.random() - 0.5) * j, -0.06 + Math.sin(v.pitch) * d + (Math.random() - 0.5) * j, Math.cos(v.yaw) * Math.cos(v.pitch) * d + 0.25); c.lookAt(0, -0.06, 0.25);
    c.setViewOffset(innerWidth, innerHeight, -v.shiftX * innerWidth, -v.shiftY * innerHeight, innerWidth, innerHeight);
    c.updateMatrixWorld(); R.updateMatrixWorld();
    const u = this.bg.userData.u; u.uT.value = t; u.uFever.value = this.fever; u.uPulse.value = this.pulse;
    this.parts.faceQ.copy(R.quaternion).invert().multiply(c.quaternion);
    this.char?.update(dt, t, look); this.noodles.update(dt); this.parts.update(dt);
  }
  render(raw) {
    this.r.render(this.scene, this.cam);
    // drop the resolution if the device cannot keep up
    if (document.visibilityState === 'visible' && raw < 0.25) { this.slow = raw > 0.024 ? this.slow + 1 : Math.max(0, this.slow - 0.5); if (this.slow > 70 && this.dpr > 0.85 && !this.lockRes) { this.dpr = Math.max(0.85, this.dpr * 0.8); this.slow = 0; this.resize(); } }
  }
}
