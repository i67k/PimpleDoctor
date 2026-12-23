// Renderer, camera, light, background and the patient on the chair.
import * as T from '../vendor/three.min.js';
import { Cry } from './cry.js';
import { Skin, MAX_MARKS, MAX_PRESS } from './skin.js';
import { Character } from './character.js';
import { Face, shared, person } from './model.js';
import { Noodles, Particles, Steam } from './fx.js';
import { Strip } from './strip.js';
import { Blemishes } from './blemish.js';
import { clamp, damp } from './util.js';

const DIR = new URL('../assets/face/', import.meta.url).href;

/** Studio light as an environment map, built from a few glowing panels. */
function studioEnv(renderer) {
  const s = new T.Scene(), add = (c, i, w, h, x, y, z) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new T.Mesh(new T.SphereGeometry(20, 24, 16), new T.MeshBasicMaterial({ color: new T.Color('#8a8d8e').multiplyScalar(0.42), side: T.BackSide })));
  add('#fff9f2', 10, 5, 7, -7, 6, 8); add('#eef4ff', 4, 2, 9, 9, 2, 6); add('#e9d3c4', 1.4, 12, 5, 0, -9, 4); add('#e4edf2', 4, 8, 6, 6, 5, -9); add('#ffffff', 6, 5, 2, 1, 10, 3);
  const g = new T.PMREMGenerator(renderer), t = g.fromScene(s, 0.02).texture; g.dispose(); return t;
}

function backdrop() {
  const u = { uT: { value: 0 }, uFever: { value: 0 }, uAsp: { value: 1 }, uPulse: { value: 0 } };
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: u,
    vertexShader: 'varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,1.0,1.0); }',
    fragmentShader: `varying vec2 v; uniform float uT,uFever,uAsp,uPulse;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
      #define BX(c,s,b) (smoothstep(-(s).x-b,-(s).x+b,p.x-(c).x)*smoothstep((s).x+b,(s).x-b,p.x-(c).x)*smoothstep(-(s).y-b,-(s).y+b,p.y-(c).y)*smoothstep((s).y+b,(s).y-b,p.y-(c).y))
      void main(){
        vec2 p=v*vec2(uAsp,1.0); float r=length(p-vec2(0.0,.05));
        // a treatment room, far out of focus
        vec3 wall=mix(vec3(.255,.300,.310),vec3(.44,.475,.475),smoothstep(-1.0,1.1,v.y)); vec3 col=mix(wall,wall*vec3(1.10,1.02,.92),smoothstep(-.2,1.4,p.x));
        float sx=uAsp;
        float win=BX(vec2(-sx*.80,.38),vec2(.36,.62),.13); float bars=1.0-.30*exp(-pow((p.x+sx*.80)/.05,2.0))-.24*exp(-pow((p.y-.36)/.05,2.0)); col=mix(col,vec3(.86,.93,.97)*bars,win*.80); col+=vec3(.10,.115,.12)*exp(-dot(p-vec2(-sx*.8,.4),p-vec2(-sx*.8,.4))*.9);
        col=mix(col,vec3(.53,.545,.53),BX(vec2(sx*.84,.02),vec2(.44,.80),.10)*.55); for(int i=0;i<3;i++){ float y=.46-float(i)*.42; col=mix(col,vec3(.25,.26,.25),BX(vec2(sx*.84,y-.13),vec2(.42,.018),.055)*.6); for(int j=0;j<4;j++){ float q=float(i*4+j); vec2 o=vec2(sx*.84-.30+float(j)*.19+.04*h(vec2(q,3.0)),y); vec3 t=mix(vec3(.80,.80,.76),mix(vec3(.16,.42,.42),vec3(.62,.32,.22),step(.6,h(vec2(q,5.0)))),step(.45,h(vec2(q,4.0)))); col=mix(col,t,BX(o,vec2(.045,.07+.04*h(vec2(q,6.0))),.065)*.62); } }
        col+=vec3(1.0,.93,.80)*.30*smoothstep(.36,.0,length((p-vec2(sx*.34,1.02))*vec2(.8,1.5))); col=mix(col,vec3(.17,.20,.205),smoothstep(-.55,-1.05,p.y)*.6);
        col*=1.0-.20*smoothstep(.7,2.1,r); col=mix(vec3(dot(col,vec3(.3,.59,.11))),col,.9);
        // locked in: the room falls away, a warm glow breathes behind the head
        vec3 hot=col*vec3(.34,.24,.22)+vec3(.62,.20,.07)*exp(-r*r*.9)*(.75+.25*sin(uT*5.0)); col=mix(col,hot,uFever*.92); col+=uPulse*.06*vec3(1.0,.95,.85);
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
    const s = this.scene = new T.Scene(); s.environment = studioEnv(r); s.environmentIntensity = 0.62;
    this.cam = new T.PerspectiveCamera(26, 1, 0.5, 40);
    const key = this.key = new T.DirectionalLight('#fff7ef', 2.25); key.position.set(-3.6, 3.5, 4.4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 4; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.04;
    Object.assign(key.shadow.camera, { left: -2.8, right: 2.8, top: 2.2, bottom: -4.2, near: 0.5, far: 15 }); s.add(key);
    const rim = new T.DirectionalLight('#dbe9f2', 0.9); rim.position.set(4, 1.5, -2.5); s.add(rim);
    const rim2 = new T.DirectionalLight('#f3e6dc', 0.55); rim2.position.set(-4.5, 0.4, -1.6); s.add(rim2);
    this.bg = backdrop(); s.add(this.bg);
    this.root = new T.Group(); s.add(this.root);
    this.skin = new Skin(Math.min(8, r.capabilities.getMaxAnisotropy())); this.noodles = new Noodles(this.root); this.parts = new Particles(this.root);
    this.blem = new Blemishes(this.root, 70); this.tiny = new Blemishes(this.root, 340, 6, 18); this.steam = new Steam(this.root); this.strip = new Strip(this.root); this.cry = new Cry(this.root);
    this.view = { yaw: 0, pitch: 0, tyaw: 0, tpitch: 0, zoom: 1, tzoom: 1, shiftX: 0, tshiftX: 0, shiftY: 0, tshiftY: 0, fx: 0, tfx: 0, fy: 0, tfy: 0 };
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
    for (let i = 0; i < MAX_PRESS; i++) { const f = u.uForce.value[i]; if (f < 0.004) continue; const c = u.uPress.value[i], a = u.uAxis.value[i], r = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z), R = a.x, v = (r - R) / (R * 0.55); h += f * (a.z * Math.exp((-r * r) / (R * R * 0.8)) - a.y * Math.exp(-v * v) - 0.01 * Math.exp((-r * r) / (R * R * 9))); }
    return h;
  }
  setPress(i, p, shape, f) { const u = this.skin.u; if (p) { u.uPress.value[i].copy(p); u.uAxis.value[i].fromArray(shape); } u.uForce.value[i] = f; }
  /** marks: [{pos,R,h,red,white}] */
  setMarks(list) { const n = Math.min(MAX_MARKS, list.length), a = this.skin.marks; for (let i = 0; i < n; i++) { const m = list[i], o = i * 4, q = (MAX_MARKS + i) * 4; a[o] = m.pos.x; a[o + 1] = m.pos.y; a[o + 2] = m.pos.z; a[o + 3] = m.R; a[q] = m.h; a[q + 1] = m.red; a[q + 2] = m.white || 0; } this.skin.u.uMarkN.value = n; this.skin.markTex.needsUpdate = true; }
  /** Screen point -> {pos, n} on the skin in head space, or null. */
  pick(cx, cy) {
    if (!this.face) return null; const o = new T.Vector3(), d = new T.Vector3((cx / innerWidth) * 2 - 1, 1 - (cy / innerHeight) * 2, 0.5).unproject(this.cam);
    o.copy(this.cam.position); d.sub(o).normalize(); const inv = new T.Matrix4().copy(this.root.matrixWorld).invert(); o.applyMatrix4(inv); d.transformDirection(inv);
    const h = this.face.raycast(o.toArray(), d.toArray()); if (!h) return null; const n = this.face.normal(h[0], h[1]); return { pos: new T.Vector3(...h), n: new T.Vector3(...n) };
  }
  /** Turns the head: dx, dy in screen widths. */
  orbit(dx, dy) { const v = this.view; v.tyaw = clamp(v.tyaw - dx * 2.6, -0.95, 0.95); v.tpitch = clamp(v.tpitch + dy * 1.8, -0.5, 0.5); }
  /** Zooms by a factor, keeping what is under the pointer in view. */
  zoomBy(k, x, y) {
    const v = this.view, z = clamp(v.tzoom * k, 0.36, 1.25), h = x === undefined ? null : this.pick(x, y), f = clamp((1 - z) / 0.5); if (h && z < v.tzoom) { const s = 1 - z / v.tzoom; v.tfx += (h.pos.x - v.tfx) * s * 1.3; v.tfy += (h.pos.y + 0.06 - v.tfy) * s * 1.3; }
    v.tzoom = z; v.tfx = clamp(v.tfx, -0.7 * f, 0.7 * f); v.tfy = clamp(v.tfy, -0.85 * f, 0.85 * f);
  }
  resetView() { const v = this.view; v.tyaw = v.tpitch = v.tfx = v.tfy = 0; }
  toScreen(p) { const v = p.clone().applyMatrix4(this.root.matrixWorld).project(this.cam); return [(v.x * 0.5 + 0.5) * innerWidth, (0.5 - v.y * 0.5) * innerHeight]; }
  right() { return new T.Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion).applyQuaternion(this.root.quaternion.clone().invert()); }
  up() { return new T.Vector3(0, 1, 0).applyQuaternion(this.cam.quaternion).applyQuaternion(this.root.quaternion.clone().invert()); }
  update(dt, look) {
    this.time += dt; const v = this.view, t = this.time;
    for (const [a, b] of [['yaw', 'tyaw'], ['pitch', 'tpitch'], ['zoom', 'tzoom'], ['shiftX', 'tshiftX'], ['shiftY', 'tshiftY'], ['fx', 'tfx'], ['fy', 'tfy']]) v[a] = damp(v[a], v[b], 7, dt);
    this.shake = damp(this.shake, 0, 9, dt); this.fever = damp(this.fever, this.feverOn ? 1 : 0, 5, dt); this.pulse = damp(this.pulse, 0, 6, dt); this.clean = damp(this.clean, this.cleanT, 3, dt); this.turn = damp(this.turn, 0, 5, dt);
    this.skin.u.uClean.value = this.clean; this.skin.u.uGlow.value = this.fever * 0.9;
    const R = this.root; R.rotation.set(Math.sin(t * 0.7) * 0.008 + this.nudge.y, Math.sin(t * 0.5) * 0.014 + this.nudge.x + this.turn * this.turn * 5.2, Math.sin(t * 0.43) * 0.006); R.position.y = Math.sin(t * 1.15) * 0.008 - this.turn * 0.4; this.nudge.multiplyScalar(Math.exp(-8 * dt));
    const d = this.dist * v.zoom, c = this.cam, j = this.shake * 0.035;
    c.position.set(v.fx + Math.sin(v.yaw) * Math.cos(v.pitch) * d + (Math.random() - 0.5) * j, -0.06 + v.fy + Math.sin(v.pitch) * d + (Math.random() - 0.5) * j, Math.cos(v.yaw) * Math.cos(v.pitch) * d + 0.25); c.lookAt(v.fx, -0.06 + v.fy, 0.25);
    c.setViewOffset(innerWidth, innerHeight, -v.shiftX * innerWidth, -v.shiftY * innerHeight, innerWidth, innerHeight);
    c.updateMatrixWorld(); R.updateMatrixWorld();
    const u = this.bg.userData.u; u.uT.value = t; u.uFever.value = this.fever; u.uPulse.value = this.pulse;
    this.parts.faceQ.copy(R.quaternion).invert().multiply(c.quaternion);
    this.char?.update(dt, t, look); this.noodles.update(dt); this.parts.update(dt); this.wet = damp(this.wet || 0, this.wetT || 0, 1.6, dt); this.skin.u.uWet.value = this.wet; this.steam.update(dt, this.parts.faceQ); this.strip.update(dt, this.char); this.cry.update(dt, this.char, this.parts); this.mad = damp(this.mad || 0, this.madT || 0, 4, dt); this.skin.u.uMad.value = this.mad; if (this.char) this.char.anger = this.mad;
  }
  render(raw) {
    this.blem.flush(); this.tiny.flush();
    this.r.render(this.scene, this.cam);
    // drop the resolution if the device cannot keep up
    if (document.visibilityState === 'visible' && raw < 0.25) { this.slow = raw > 0.024 ? this.slow + 1 : Math.max(0, this.slow - 0.5); if (this.slow > 70 && this.dpr > 0.85 && !this.lockRes) { this.dpr = Math.max(0.85, this.dpr * 0.8); this.slow = 0; this.resize(); } }
  }
}
