// The big cry after a knockout: tears run down the cheeks, snot pours out of
// both nostrils, hangs over the lip and blows a bubble.
import * as T from '../vendor/three.min.js';
import { clamp, damp, lerp, smooth } from './util.js';

const N = 64, K = 12, V = () => new T.Vector3(), A = V(), B = V(), S = V(), W = V(), P = V(), O = V();
const SNOT = ['#c3cf5c', '#aebd45', '#dbe08c'], TEAR = ['#e8f6ff', '#ffffff'];

/** One trail of liquid on the skin. path: rest points, hang: from this point on it dangles freely. */
class Stream {
  constructor(parent, mat, o) {
    Object.assign(this, o); const g = this.g = new T.BufferGeometry(), I = []; g.setAttribute('position', new T.BufferAttribute(new Float32Array((N + 1) * (K + 1) * 3), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array((N + 1) * (K + 1) * 3), 3).setUsage(T.DynamicDrawUsage));
    for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) { const a = i * (K + 1) + k, b = a + K + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } g.setIndex(I);
    this.m = new T.Mesh(g, mat); this.m.frustumCulled = false; this.m.visible = false; this.m.renderOrder = 4; this.m.castShadow = o.snot; parent.add(this.m); this.at = Array.from({ length: N + 1 }, V); this.f = 0;
  }
  lay(face) { // follows the relief, smoothed like a thick liquid would
    const p = []; for (let i = 0; i <= N; i++) { const t = i / N, [x, y] = this.way(t); p.push([x, y, face.height(x, y)]); }
    let h = -1; for (let i = 0; i <= N; i++) if (h < 0 && p[i][1] < this.hang) h = i; this.h = h; if (h > 0) for (let i = h; i <= N; i++) { const d = i - h; p[i][2] = p[h - 1][2] + 0.02 * Math.min(1, d / 4); p[i][0] = p[h - 1][0]; }
    this.p = p.map(([x, y, z], i) => { let s = 0, n = 0; for (let k = -2; k <= 2; k++) { const q = p[clamp(i + k, 0, N)]; s += q[2]; n++; } return [x, y, Math.max(h > 0 && i >= h ? z : s / n, z - 0.004)]; });
    this.n = this.p.map(([x, y], i) => (h > 0 && i >= h ? [0, 0, 1] : face.normal(x, y))); this.v = this.p.map(([x, y]) => face.vertex(x, y)); this.f = 0;
  }
  update(dt, t, on, char, fade) {
    this.f = on ? damp(this.f, 1, this.speed, dt) : this.f; const show = this.f > 0.01 && fade > 0.01; this.m.visible = show; if (!show) return; const pos = this.g.attributes.position.array, nor = this.g.attributes.normal.array, len = this.f * (this.snot ? 0.93 + 0.07 * Math.sin(t * 2.3 + this.ph) : 1);
    for (let i = 0; i <= N; i++) { // the trail is squeezed into the part that has flowed so far
      const u = (i / N) * len * N, a = Math.min(N - 1, u | 0), f = u - a, p = this.p[a], q = this.p[a + 1], w = this.at[i]; w.set(lerp(p[0], q[0], f), lerp(p[1], q[1], f), lerp(p[2], q[2], f)); const free = this.h > 0 && a >= this.h; char.disp(free ? this.v[this.h - 1] : this.v[a], O); w.add(O); if (free) { const d = (a + f - this.h) / N; w.x += Math.sin(t * 3.1 + this.ph + d * 5) * d * 0.05; w.z += Math.cos(t * 2.3 + this.ph) * d * 0.03; }
    }
    for (let i = 0; i <= N; i++) {
      const c = this.at[i], s = i / N, m = this.n[Math.min(N, Math.round(s * len * N))]; A.copy(this.at[Math.min(N, i + 1)]).sub(this.at[Math.max(0, i - 1)]).normalize(); B.set(m[0], m[1], m[2]); S.crossVectors(A, B).normalize(); B.crossVectors(S, A).normalize();
      const free = this.h > 0 && s * len * N > this.h ? 1 : 0, wave = Math.sin(s * 19 - t * (this.snot ? 4 : 9) + this.ph) * 0.5 + 0.5; let r = this.r * (this.snot ? 0.62 + 0.26 * wave : 0.45 + 0.35 * wave * wave); r *= smooth(0, 0.04, s) * 0.45 + 0.55; r = lerp(r, r * 0.6, free * (1 - smooth(0.78, 0.92, s))); r += this.r * (this.snot ? 0.75 : 0.6) * Math.exp(-(((s - 0.915) / 0.05) ** 2)); r *= Math.sqrt(clamp((1 - s) / 0.085)) * fade; const flat = free ? 0.95 : this.snot ? 0.62 : 0.42;
      for (let k = 0; k <= K; k++) { const a = (k / K) * 6.28318, x = Math.cos(a), y = Math.sin(a), o = (i * (K + 1) + k) * 3; pos[o] = c.x + S.x * x * r + B.x * y * r * flat; pos[o + 1] = c.y + S.y * x * r + B.y * y * r * flat; pos[o + 2] = c.z + S.z * x * r + B.z * y * r * flat; W.copy(S).multiplyScalar(x * flat).addScaledVector(B, y).normalize(); nor[o] = W.x; nor[o + 1] = W.y; nor[o + 2] = W.z; }
    }
    this.g.attributes.position.needsUpdate = this.g.attributes.normal.needsUpdate = true;
  }
}

export class Cry {
  constructor(parent) { this.parent = parent; this.t = 0; this.left = 0; this.fade = 0; this.list = null; }
  build() {
    const tear = new T.MeshPhysicalMaterial({ color: '#dff0f7', roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.42, envMapIntensity: 3.2, depthWrite: false }), snot = new T.MeshPhysicalMaterial({ color: '#b3c24a', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, opacity: 0.86, emissive: '#5d6a12', emissiveIntensity: 0.32, envMapIntensity: 1.8 });
    const b = this.bub = new T.Mesh(new T.SphereGeometry(1, 40, 28), new T.MeshPhysicalMaterial({ color: '#c7d57a', roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.01, transparent: true, opacity: 0.38, envMapIntensity: 4, depthWrite: false })); b.visible = false; b.renderOrder = 6; b.frustumCulled = false; this.parent.add(b); this.list = [];
    for (const s of [1, -1]) {
      this.list.push(new Stream(this.parent, tear, { snot: false, r: 0.021, ph: s, speed: 2.4, hang: -9, way: (t) => [s * (0.4 + 0.035 * Math.sin(t * 5)), this.ey - 0.13 - t * 0.88] }), new Stream(this.parent, tear, { snot: false, r: 0.015, ph: s + 3, speed: 1.5, hang: -9, way: (t) => [s * (0.31 - 0.03 * t), this.ey - 0.13 - t * 0.6] }));
      this.list.push(new Stream(this.parent, snot, { snot: true, r: 0.034, ph: s * 2, speed: s > 0 ? 1.15 : 0.85, hang: -0.53, way: (t) => [s * (0.088 + 0.012 * Math.sin(t * 3)), -0.295 - t * (s > 0 ? 0.62 : 0.46)] }));
    }
  }
  start(face, eyeY, secs) { if (!this.list) this.build(); this.ey = eyeY; this.face = face; for (const s of this.list) s.lay(face); this.left = secs; this.t = 0; this.fade = 1; this.bt = -0.9; this.side = 1; }
  stop() { this.left = 0; this.fade = 0; if (this.list) { for (const s of this.list) s.m.visible = false; this.bub.visible = false; } }
  update(dt, char, parts) {
    if (this.fade <= 0 || !char) return; if (char.face !== this.face) return this.stop(); this.t += dt; this.left -= dt; const on = this.left > 0; if (!on) this.fade = Math.max(0, this.fade - dt * 1.4); for (const s of this.list) s.update(dt, this.t, on, char, this.fade);
    this.bt += dt; const k = clamp(this.bt / 1.5), z = this.bub; z.visible = on && this.bt > 0; // the bubble swells with every sob
    if (z.visible) { const s = this.side, r = 0.13 * smooth(0, 1, k) * (0.93 + 0.07 * Math.sin(this.t * 9)) + 0.004; P.set(s * (0.09 + r * 0.35), -0.3 - r * 0.45, this.face.height(s * 0.09, -0.33) + 0.05 + r * 0.7); z.position.copy(P); z.scale.set(r, r * 1.05, r); if (k >= 1) { z.visible = false; this.bt = -0.35; this.side = -s; parts.burst(P, B.set(s * 0.2, 0.1, 1).normalize(), 16, 1.1, SNOT); this.pop?.(); } }
    if (on && Math.random() < dt * 9) { const s = Math.random() < 0.5 ? -1 : 1, x = s * 0.44, y = this.ey - 0.05; parts.burst(P.set(x, y, this.face.height(x, y) + 0.04), B.set(s * 0.8, 0.5, 0.6).normalize(), 1, 0.7, TEAR); }
  }
}
