// Instanced effects living in head space: squeezed-out noodles, plugs, pimple
// matter, droplets and sparkles.
import * as T from '../vendor/three.min.js';
import { clamp } from './util.js';

const UP = new T.Vector3(0, 1, 0), M = new T.Matrix4(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), D = new T.Vector3(), C = new T.Color();
const HIDE = new T.Matrix4().makeScale(0, 0, 0);
const inst = (geo, mat, n, color = true) => {
  const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  for (let i = 0; i < n; i++) { m.setMatrixAt(i, HIDE); if (color) m.setColorAt(i, C.set('#fff')); }
  return m;
};

/** Soft noodles that curl while they are pushed out of a pore. */
export class Noodles {
  constructor(parent, n = 230) {
    const R = 34, K = 8, pos = [], idx = [];
    for (let i = 0; i < R; i++) for (let j = 0; j < K; j++) pos.push(i / (R - 1), (j / K) * 6.28318, 0);
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < K; j++) { const a = i * K + j, b = i * K + ((j + 1) % K); idx.push(a, a + K, b, b, a + K, b + K); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx);
    this.a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); // grow, length, radius, seed
    g.setAttribute('aN', this.a);
    const mat = new T.MeshStandardMaterial({ roughness: 0.3, side: T.DoubleSide }); this.time = { value: 0 };
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aN; uniform float uTime; varying float vT,vK;
        vec3 mid(float s){ // centre line by distance from the skin
          float L=aN.y, x=s/L, seed=aN.w; float st=step(0.0,seed); L*=1.0; float A=(.05+.25*st)*L*smoothstep(0.0,.75,x)*(.6+.4*sin(seed));
          float a=x*(5.0+2.5*sin(seed*1.7))+seed+aN.x*2.2; float w=.018*sin(uTime*7.0+seed+x*4.0)*x;
          vec3 down=normalize(vec3(0.0,-1.0,.15)*mat3(instanceMatrix)+1e-5);
          return vec3((cos(a)-cos(seed+aN.x*2.2))*A+w,s*(1.0-.42*x),(sin(a)-sin(seed+aN.x*2.2))*A)+down*x*x*L*(.10+.32*st); }`)
        .replace('#include <beginnormal_vertex>', `
        float t=position.x, s=max(0.0,(aN.x-t)*aN.y); vT=t; vec3 c0=mid(s), tg=normalize(mid(s+.004)-c0+vec3(0.0,1e-5,0.0));
        vec3 sx=normalize(cross(tg,vec3(.31,.17,.93))), sy=cross(tg,sx);
        vK=step(abs(aN.w),900.0); float cap=min(t,1.0-t)/(aN.z>.035?.5:.07); float rr=aN.z*sqrt(clamp(1.0-pow(1.0-min(cap,1.0),2.0),0.0,1.0))*(1.0+.10*sin(t*46.0+aN.w)+.07*sin(t*97.0+aN.w*2.0)); if(aN.x-t<=0.0) rr=0.0;
        vec3 rd=cos(position.y)*sx+sin(position.y)*sy; vec3 objectNormal=rd;`)
        .replace('#include <begin_vertex>', 'vec3 transformed=c0+rd*rr;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT,vK;')
        .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb*=mix(vec3(.10,.06,.045),vec3(1.0),max(1.0-vK,smoothstep(.02,.15,vT)))*(.90+.16*sin(vT*71.0)*sin(vT*33.0));`)
        .replace('#include <aomap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*.07;');
    };
    this.mesh = inst(g, mat, n); parent.add(this.mesh); this.items = Array(n).fill(null); this.n = n;
  }
  /** kind: bh (default), gold, pus, cyst, big, hair */
  add(pos, nrm, seed, kind) {
    let i = this.items.indexOf(null); if (i < 0) i = this.items.findIndex((x) => x.fly); if (i < 0) return null;
    const r = (seed % 97) / 97, q = (seed % 31) / 31, [len, rad, cols] = { pus: [0.13 + r * 0.08, 0.0125 + q * 0.004, ['#f4dfa0', '#f0d48c', '#f7e8bd']], cyst: [0.34 + r * 0.12, 0.021 + q * 0.004, ['#efdca6', '#e9cf93', '#f3e4bb']], big: [0.3 + r * 0.06, 0.025, ['#d3b47c', '#c9a56a']], sac: [0.17, 0.052, ['#e3bfa6', '#dcb39a']], hair: [0.4 + r * 0.14, 0.0026, ['#2a1b14', '#20140f']], gold: [0.2, 0.0105, ['#ffbf1f']] }[kind] || [0.12 + r * 0.13, 0.0075 + q * 0.0035, ['#f6e4b9', '#f1dba6', '#ead29b', '#f8ebcb']];
    // the seed also carries two flags: negative = stiff, above 900 = no dark tip
    const it = { i, pos: new T.Vector3(...pos), nrm: nrm.clone(), q: new T.Quaternion().setFromUnitVectors(UP, nrm), grow: 0, len, rad, seed: (kind === 'big' || kind === 'hair' || kind === 'sac' ? -1 : 1) * (0.37 * (seed + 1) + (kind === 'pus' || kind === 'cyst' || kind === 'sac' ? 1000 : 0)), fly: null, suck: null };
    this.items[i] = it; this.mesh.setColorAt(i, C.set(cols[seed % cols.length])); this.mesh.instanceColor.needsUpdate = true; return it;
  }
  /** Sucked into a nozzle; `mouth` keeps moving with the tool. */
  suck(it, mouth, done) { it.grow = 1; it.suck = { mouth, t: 0, done }; }
  launch(it, power = 1) { it.grow = 1.0; it.fly = { v: it.nrm.clone().multiplyScalar(0.9 * power).add(D.set((Math.random() - 0.5) * 0.5, 0.75 * power, 0.55)), w: new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), s: 5 + Math.random() * 8, t: 0 }; }
  drop(it) { if (it && this.items[it.i] === it) { this.items[it.i] = null; this.mesh.setMatrixAt(it.i, HIDE); } }
  update(dt) {
    this.time.value += dt; const a = this.a.array;
    for (const it of this.items) {
      if (!it) continue; let k = 1;
      if (it.suck) { const f = it.suck; f.t += dt / 0.16; if (f.t >= 1) { this.drop(it); f.done?.(); continue; } it.pos.lerp(f.mouth, clamp(f.t * f.t)); k = 1 - 0.55 * f.t; }
      if (it.fly) { const f = it.fly; f.t += dt; f.v.y -= 4.4 * dt; it.pos.addScaledVector(f.v, dt); it.q.premultiply(Q.setFromAxisAngle(f.w, f.s * dt)); k = 1 - clamp((f.t - 0.75) / 0.4); if (f.t > 1.15) { this.drop(it); continue; } }
      a[it.i * 4] = it.grow; a[it.i * 4 + 1] = it.len; a[it.i * 4 + 2] = it.rad; a[it.i * 4 + 3] = it.seed;
      this.mesh.setMatrixAt(it.i, M.compose(it.pos, it.q, S.setScalar(k)));
    }
    this.a.needsUpdate = true; this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function starTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 30); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.16, 'rgba(255,255,255,.55)'); r.addColorStop(0.45, 'rgba(255,255,255,.08)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, k = i % 2 ? 3 : 30; g.lineTo(32 + Math.cos(a) * k, 32 + Math.sin(a) * k); } g.fill();
  return new T.CanvasTexture(c);
}

export class Particles {
  constructor(parent, n = 240) {
    this.drops = inst(new T.IcosahedronGeometry(1, 2), new T.MeshStandardMaterial({ roughness: 0.22 }), n);
    this.stars = inst(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: starTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }), 160);
    parent.add(this.drops, this.stars); this.d = []; this.s = []; this.dn = n; this.faceQ = new T.Quaternion();
  }
  burst(p, n, count, power, colors) { for (let i = 0; i < count && this.d.length < this.dn; i++) { const v = new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.7 * power).addScaledVector(n, (0.8 + Math.random() * 1.7) * power); v.y += 0.5 * power; this.d.push({ p: p.clone(), v, r: (0.007 + Math.random() ** 2 * 0.022) * (0.7 + power * 0.4), t: 0, life: 0.5 + Math.random() * 0.45, c: colors[(Math.random() * colors.length) | 0] }); } }
  sparkle(p, n, count, power, colors, spread = 0) { for (let i = 0; i < count && this.s.length < 160; i++) { const v = new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.3).multiplyScalar(1.2 * power).addScaledVector(n, 0.5 * power); const q = p.clone(); if (spread) q.add(D.set((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, 0)); this.s.push({ p: q, v, r: 0.05 + Math.random() * 0.1, t: -Math.random() * 0.12, life: 0.45 + Math.random() * 0.5, c: colors[(Math.random() * colors.length) | 0], a: Math.random() * 6 }); } }
  update(dt) {
    let i = 0;
    this.d = this.d.filter((q) => (q.t += dt) < q.life);
    for (const q of this.d) { q.v.y -= 5.5 * dt; q.p.addScaledVector(q.v, dt); const sp = q.v.length(), k = q.r * Math.sqrt(1 - q.t / q.life); Q.setFromUnitVectors(UP, D.copy(q.v).normalize()); const st = 1 + Math.min(1.6, sp * 0.5); this.drops.setMatrixAt(i, M.compose(q.p, Q, S.set(k / Math.sqrt(st), k * st, k / Math.sqrt(st)))); this.drops.setColorAt(i++, C.set(q.c)); }
    this.drops.count = i; this.drops.instanceMatrix.needsUpdate = true; this.drops.instanceColor.needsUpdate = true; i = 0;
    this.s = this.s.filter((q) => (q.t += dt) < q.life);
    for (const q of this.s) { if (q.t < 0) continue; q.v.multiplyScalar(1 - 2.5 * dt); q.p.addScaledVector(q.v, dt); const f = q.t / q.life, k = q.r * Math.sin(Math.PI * Math.min(1, f * 1.1 + 0.05)); Q.copy(this.faceQ).multiply(Q2.setFromAxisAngle(D.set(0, 0, 1), q.a + f)); this.stars.setMatrixAt(i, M.compose(q.p, Q, S.setScalar(Math.max(0, k)))); this.stars.setColorAt(i++, C.set(q.c)); }
    this.stars.count = i; this.stars.instanceMatrix.needsUpdate = true; this.stars.instanceColor.needsUpdate = true;
  }
}

/** Soft clouds from the steamer. */
export class Steam {
  constructor(parent, n = 46) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, d = Math.random() * 30, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 14 + Math.random() * 20, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,.17)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }
    const m = new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.34 }); this.mesh = inst(new T.PlaneGeometry(1, 1), m, n); this.mesh.renderOrder = 7; parent.add(this.mesh); this.p = []; this.n = n;
  }
  puff(pos, dir) { if (this.p.length < this.n) this.p.push({ p: pos.clone(), v: dir.clone().multiplyScalar(0.5 + Math.random() * 0.4).add(D.set((Math.random() - 0.5) * 0.35, Math.random() * 0.25, (Math.random() - 0.5) * 0.2)), t: 0, l: 0.9 + Math.random() * 0.7, a: Math.random() * 6 }); }
  update(dt, faceQ) {
    let i = 0; this.p = this.p.filter((q) => (q.t += dt) < q.l); for (const q of this.p) { q.v.multiplyScalar(1 - 2.2 * dt); q.v.y += 0.35 * dt; q.p.addScaledVector(q.v, dt); const f = q.t / q.l, k = (0.12 + 0.75 * Math.sqrt(f)) * Math.min(1, (1 - f) * 2.5); Q.copy(faceQ).multiply(Q2.setFromAxisAngle(D.set(0, 0, 1), q.a + f * 0.8)); this.mesh.setMatrixAt(i++, M.compose(q.p, Q, S.setScalar(k))); }
    this.mesh.count = i; this.mesh.visible = i > 0; this.mesh.instanceMatrix.needsUpdate = true;
  }
}
