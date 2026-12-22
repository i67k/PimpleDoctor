// Instanced effects living in head space: squeezed-out noodles, plugs, pimple
// heads, droplets, sparkles, and the gloved fingers of all players.
import * as T from '../vendor/three.min.js';
import { clamp, damp, lerp, smooth } from './util.js';

const UP = new T.Vector3(0, 1, 0), M = new T.Matrix4(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), D = new T.Vector3(), C = new T.Color();
const HIDE = new T.Matrix4().makeScale(0, 0, 0);
const inst = (geo, mat, n, color = true) => {
  const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  for (let i = 0; i < n; i++) { m.setMatrixAt(i, HIDE); if (color) m.setColorAt(i, C.set('#fff')); }
  return m;
};

/** Soft noodles that curl while they are pushed out of a pore. */
export class Noodles {
  constructor(parent, n = 110) {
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
        attribute vec4 aN; uniform float uTime; varying float vT;
        vec3 mid(float s){ // centre line by distance from the skin
          float L=aN.y, x=s/L, seed=aN.w; float A=.30*L*smoothstep(0.0,.75,x)*(.6+.4*sin(seed));
          float a=x*(5.0+2.5*sin(seed*1.7))+seed+aN.x*2.2; float w=.018*sin(uTime*7.0+seed+x*4.0)*x;
          vec3 down=normalize(vec3(0.0,-1.0,.15)*mat3(instanceMatrix)+1e-5);
          return vec3((cos(a)-cos(seed+aN.x*2.2))*A+w,s*(1.0-.42*x),(sin(a)-sin(seed+aN.x*2.2))*A)+down*x*x*L*.42; }`)
        .replace('#include <beginnormal_vertex>', `
        float t=position.x, s=max(0.0,(aN.x-t)*aN.y); vT=t; vec3 c0=mid(s), tg=normalize(mid(s+.004)-c0+vec3(0.0,1e-5,0.0));
        vec3 sx=normalize(cross(tg,vec3(.31,.17,.93))), sy=cross(tg,sx);
        float cap=min(t,1.0-t)/.07; float rr=aN.z*sqrt(clamp(1.0-pow(1.0-min(cap,1.0),2.0),0.0,1.0))*(1.0+.12*sin(t*46.0+aN.w)); if(aN.x-t<=0.0) rr=0.0;
        vec3 rd=cos(position.y)*sx+sin(position.y)*sy; vec3 objectNormal=rd;`)
        .replace('#include <begin_vertex>', 'vec3 transformed=c0+rd*rr;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT;')
        .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb*=mix(vec3(.13,.09,.07),vec3(1.0),smoothstep(.03,.19,vT));`)
        .replace('#include <aomap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*.16;');
    };
    this.mesh = inst(g, mat, n); parent.add(this.mesh); this.items = Array(n).fill(null); this.n = n;
  }
  add(pos, nrm, seed, gold) {
    let i = this.items.indexOf(null); if (i < 0) i = this.items.findIndex((x) => x.fly); if (i < 0) return null;
    const r = (seed % 97) / 97, it = { i, pos: new T.Vector3(...pos), nrm: nrm.clone(), q: new T.Quaternion().setFromUnitVectors(UP, nrm), grow: 0, len: 0.17 + r * 0.17, rad: 0.0078 + ((seed % 31) / 31) * 0.004, seed: seed * 0.37, fly: null };
    this.items[i] = it; this.mesh.setColorAt(i, C.set(gold ? '#ffbf1f' : ['#fff1cf', '#ffe9bb', '#fbe3b8', '#fff6e0'][seed % 4])); this.mesh.instanceColor.needsUpdate = true; return it;
  }
  launch(it, power = 1) { it.grow = 1.0; it.fly = { v: it.nrm.clone().multiplyScalar(0.9 * power).add(D.set((Math.random() - 0.5) * 0.5, 0.75 * power, 0.55)), w: new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), s: 5 + Math.random() * 8, t: 0 }; }
  drop(it) { if (it && this.items[it.i] === it) { this.items[it.i] = null; this.mesh.setMatrixAt(it.i, HIDE); } }
  update(dt) {
    this.time.value += dt; const a = this.a.array;
    for (const it of this.items) {
      if (!it) continue; let k = 1;
      if (it.fly) { const f = it.fly; f.t += dt; f.v.y -= 4.4 * dt; it.pos.addScaledVector(f.v, dt); it.q.premultiply(Q.setFromAxisAngle(f.w, f.s * dt)); k = 1 - clamp((f.t - 0.75) / 0.4); if (f.t > 1.15) { this.drop(it); continue; } }
      a[it.i * 4] = it.grow; a[it.i * 4 + 1] = it.len; a[it.i * 4 + 2] = it.rad; a[it.i * 4 + 3] = it.seed;
      this.mesh.setMatrixAt(it.i, M.compose(it.pos, it.q, S.setScalar(k)));
    }
    this.a.needsUpdate = true; this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Little beads sitting in the skin: blackhead plugs and pimple heads. */
export class Beads {
  constructor(parent, n, o) { this.mesh = inst(new T.SphereGeometry(1, 18, 12), new T.MeshStandardMaterial(o), n); parent.add(this.mesh); this.free = Array.from({ length: n }, (_, i) => n - 1 - i); }
  take(color) { const i = this.free.pop(); if (i !== undefined) this.color(i, color); return i; }
  color(i, c) { this.mesh.setColorAt(i, C.set(c)); this.mesh.instanceColor.needsUpdate = true; }
  put(i, p, n, r, flat) { if (i === undefined) return; this.mesh.setMatrixAt(i, M.compose(p, Q.setFromUnitVectors(UP, n), S.set(r, r * flat, r))); this.mesh.instanceMatrix.needsUpdate = true; }
  release(i) { if (i === undefined) return; this.mesh.setMatrixAt(i, HIDE); this.mesh.instanceMatrix.needsUpdate = true; this.free.push(i); }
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

const fingerGeo = (() => { // a finger in a thin glove: tip at the origin, bending away from the skin (+z) at both joints
  const R = 32, N = 84, L = 1.12, bump = (y, c, w) => Math.exp(-(((y - c) / w) ** 2)), P = [], F = [], I = []; let cy = 0, cz = 0, py = 0;
  for (let j = 0; j <= N; j++) {
    const y = Math.pow(j / N, 1.25) * L, th = 0.26 * smooth(0.16, 0.32, y) + 0.22 * smooth(0.46, 0.68, y), d = y - py; cy += Math.cos(th) * d; cz += Math.sin(th) * d; py = y;
    const dome = y < 0.07 ? Math.sqrt(Math.max(0, 1 - ((0.07 - y) / 0.07) ** 2)) : 1, r = dome * (0.063 + 0.02 * smooth(0.1, 1, y) + 0.005 * bump(y, 0.09, 0.05) + 0.004 * bump(y, 0.245, 0.05) + 0.007 * bump(y, 0.56, 0.08) - 0.0035 * bump(y, 0.17, 0.035));
    for (let i = 0; i <= R; i++) { const a = (i / R) * 6.28318, c = Math.cos(a), s = Math.sin(a); // folds of the glove around the joints
      const w = (0.0022 * Math.sin(y * 210 + s * 2) * bump(y, 0.245, 0.04) + 0.0028 * Math.sin(y * 170 + s * 3) * bump(y, 0.56, 0.07) + 0.0012 * Math.sin(y * 60 + a * 3)) * dome, q = r + w; P.push(c * q, cy - Math.sin(th) * s * q * 0.93, cz + Math.cos(th) * s * q * 0.93); F.push(y / L); }
    if (j < N) for (let i = 0; i < R; i++) { const k = j * (R + 1) + i; I.push(k, k + R + 1, k + 1, k + 1, k + R + 1, k + R + 2); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aF', new T.Float32BufferAttribute(F, 1)); g.setIndex(I); g.computeVertexNormals(); return g;
})();

const nailGeo = new T.SphereGeometry(1, 20, 12).scale(0.04, 0.055, 0.016);
const Z = new T.Vector3(), X = new T.Vector3();

/** Two gloved fingertips. */
export class Hand {
  constructor(parent, color) {
    this.g = new T.Group(); this.g.visible = false; parent.add(this.g);
    this.mat = new T.MeshPhysicalMaterial({ color, roughness: 0.46, clearcoat: 0.45, clearcoatRoughness: 0.3, transparent: true });
    this.mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aF; varying float vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=aF;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vF;').replace('#include <color_fragment>', 'diffuseColor.a*=smoothstep(.98,.6,vF);'); };
    this.nail = new T.MeshPhysicalMaterial({ color: new T.Color(color).lerp(new T.Color('#fff'), 0.2), roughness: 0.3, clearcoat: 1 });
    this.f = [-1, 1].map((s) => { const m = new T.Mesh(fingerGeo, this.mat); m.castShadow = true; m.frustumCulled = false; m.renderOrder = 5; m.userData.s = s; const nail = new T.Mesh(nailGeo, this.nail); nail.position.set(0, 0.078, 0.052); nail.rotation.x = -0.1; m.add(nail); this.g.add(m); return m; });
    this.pos = new T.Vector3(0, 0, 1.3); this.n = new T.Vector3(0, 0, 1); this.press = 0; this.side = new T.Vector3(1, 0, 0); this.off = new T.Vector3(); this.lift = 0.1; this.on = false; this.scale = 0;
  }
  /** target: head-space point + normal; down: is squeezing */
  update(dt, target, normal, down, right, snap) {
    const show = !!target; this.scale = damp(this.scale, show ? 1 : 0, 16, dt); this.g.visible = this.scale > 0.03;
    if (target) { if (snap || this.scale < 0.1) { this.pos.copy(target); this.n.copy(normal); } else { const k = 1 - Math.exp(-26 * dt); this.pos.lerp(target, k); this.n.lerp(normal, k).normalize(); } }
    this.press = damp(this.press, down ? 1 : 0, down ? 11 : 16, dt); this.lift = damp(this.lift, down ? 0 : 0.085, 18, dt);
    this.side.copy(right).addScaledVector(this.n, -right.dot(this.n)).normalize();
    const gap = lerp(0.135, 0.088, this.press); this.gap = gap;
    for (const m of this.f) { const s = m.userData.s; m.position.copy(this.pos).add(this.off).addScaledVector(this.side, s * gap).addScaledVector(this.n, this.lift - 0.03 * this.press); D.copy(this.n).multiplyScalar(0.3).addScaledVector(this.side, s * 0.95).addScaledVector(UP, -0.85).normalize(); /* nail faces away from the skin */ Z.copy(this.n).addScaledVector(this.side, -s * 0.15); Z.addScaledVector(D, -Z.dot(D)).normalize(); X.crossVectors(D, Z); m.quaternion.setFromRotationMatrix(M.makeBasis(X, D, Z)); m.scale.setScalar(this.scale); }
  }
  dispose() { this.g.removeFromParent(); this.mat.dispose(); this.nail.dispose(); }
}
