// Everything around the skin: eyes, lids, brows, mouth, ears, clothes, hats.
import * as T from '../vendor/three.min.js';
import { Skin } from './skin.js';
import { clamp, damp, lerp, makeRng } from './util.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const std = (color, roughness = 0.7, o = {}) => new T.MeshStandardMaterial({ color, roughness, ...o });

let clothTex;
function clothBump() {
  if (clothTex) return clothTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = makeRng(4); g.fillStyle = '#777'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2600; i++) { const v = 60 + r() * 190 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.beginPath(); g.arc(r() * 128, r() * 128, 1 + r() * 1.8, 0, 7); g.fill(); }
  clothTex = new T.CanvasTexture(c); clothTex.wrapS = clothTex.wrapT = T.RepeatWrapping; return clothTex;
}
function cloth(color, rep = 9) {
  const t = clothBump().clone(); t.repeat.set(rep, rep * 0.6); t.needsUpdate = true;
  return std(color, 0.95, { bumpMap: t, bumpScale: 2.4 });
}
/** Sphere whose surface is pushed around by fn(unit vector) -> radius factor. */
function blob(rx, ry, rz, fn, mat, w = 64, h = 40) {
  const g = new T.SphereGeometry(1, w, h), p = g.attributes.position, v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = fn ? fn(v) : 1; p.setXYZ(i, v.x * k * rx, v.y * k * ry, v.z * k * rz); }
  g.computeVertexNormals();
  // weld the seam normals so no line shows
  const n = g.attributes.normal;
  for (let y = 0; y <= h; y++) { const a = y * (w + 1), b = a + w; v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  const m = new T.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
function tube(pts, r, mat, seg = 32) {
  const g = new T.TubeGeometry(new T.CatmullRomCurve3(pts), seg, 1, 10), p = g.attributes.position, c = new T.CatmullRomCurve3(pts), q = V(0, 0, 0);
  for (let i = 0; i <= seg; i++) { c.getPointAt(i / seg, q); const k = typeof r === 'function' ? r(i / seg) : r;
    for (let j = 0; j <= 10; j++) { const o = i * 11 + j; p.setXYZ(o, q.x + (p.getX(o) - q.x) * k, q.y + (p.getY(o) - q.y) * k, q.z + (p.getZ(o) - q.z) * k); } }
  g.computeVertexNormals(); const m = new T.Mesh(g, mat); m.castShadow = true; return m;
}

function irisTexture(color) {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'), r = makeRng(9), base = new T.Color(color);
  g.fillStyle = '#f7f1ea'; g.fillRect(0, 0, s, s);
  const col = (k) => { const q = base.clone(); k > 0 ? q.lerp(new T.Color('#fff2c0'), k) : q.multiplyScalar(1 + k); return '#' + q.getHexString(); };
  const R = 100, grd = g.createRadialGradient(128, 128, 30, 128, 128, R);
  grd.addColorStop(0, col(0.35)); grd.addColorStop(0.55, col(0)); grd.addColorStop(0.9, col(-0.45)); grd.addColorStop(1, col(-0.8));
  g.fillStyle = grd; g.beginPath(); g.arc(128, 128, R, 0, 7); g.fill();
  for (let i = 0; i < 150; i++) { const a = r() * 6.283, a0 = 44 + r() * 8, a1 = 66 + r() * 30; g.strokeStyle = r() < 0.5 ? col(0.4) : col(-0.4); g.globalAlpha = 0.35; g.lineWidth = 1 + r() * 1.6; g.beginPath(); g.moveTo(128 + Math.cos(a) * a0, 128 + Math.sin(a) * a0); g.lineTo(128 + Math.cos(a) * a1, 128 + Math.sin(a) * a1); g.stroke(); }
  g.globalAlpha = 1; g.fillStyle = '#0c0808'; g.beginPath(); g.arc(128, 128, 46, 0, 7); g.fill();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

const HATS = {
  turban(g, p) {
    const m = cloth(p.cloth), tw = (v) => (v.y < -0.1 ? 1 + (v.y + 0.1) * 0.5 : 1) + 0.035 * Math.sin(v.x * 5 + v.y * 13 + v.z * 3) + 0.02 * Math.sin(v.x * 11 - v.y * 9);
    const a = blob(0.93, 0.66, 0.98, tw, m); a.position.set(0, 0.98, -0.16); a.rotation.z = -0.08; g.add(a);
    const b = blob(0.42, 0.3, 0.42, (v) => 1 + 0.07 * Math.sin(Math.atan2(v.z, v.x) * 3 + v.y * 6), m, 48, 28); b.position.set(0.12, 1.58, -0.14); b.rotation.z = -0.3; g.add(b);
    g.add(roll(p.cloth2, 0.74, 0.09));
  },
  band(g, p) { hairCap(g, p.hair, 0.035, 26); g.add(roll(p.cloth, 0.72, 0.115)); },
  buns(g, p) { hairCap(g, p.hair, 0.03, 9); for (const s of [-1, 1]) { const b = blob(0.3, 0.29, 0.29, (v) => 1 + 0.045 * Math.sin(Math.atan2(v.z, v.x) * 4 + v.y * 9), std(p.hair, 0.55), 40, 26); b.position.set(s * 0.6, 1.3, -0.12); g.add(b); } g.add(roll(p.cloth, 0.74, 0.085)); },
  curls(g, p) {
    const m = std(p.hair, 0.65), r = makeRng(3), geo = new T.TorusGeometry(0.15, 0.075, 10, 22);
    for (let i = 0; i < 46; i++) { const a = r() * Math.PI * 2, y = r(), k = Math.sqrt(1 - y * y * 0.85), c = new T.Mesh(geo, m); c.position.set(Math.cos(a) * 0.86 * k, 0.74 + y * 0.62, -0.18 + Math.sin(a) * 0.8 * k); if (c.position.z > 0.5 && c.position.y < 0.95) c.position.y += 0.22; c.lookAt(0, 0.7, -0.15); c.scale.setScalar(0.85 + r() * 0.5); c.castShadow = true; g.add(c); }
    hairCap(g, p.hair, 0.03, 12); g.add(roll(p.cloth, 0.76, 0.075));
  },
  spikes(g, p) {
    const m = std(p.hair, 0.45); hairCap(g, p.hair, 0.02, 14);
    const r = makeRng(8); for (let i = 0; i < 34; i++) { const a = r() * 6.283, y = 0.15 + r() * 0.85, k = Math.sqrt(1 - y * y), d = V(Math.cos(a) * k, y, Math.sin(a) * k), c = new T.Mesh(new T.ConeGeometry(0.15, 0.5 + r() * 0.2, 8), m); c.position.set(d.x * 0.8, 0.62 + d.y * 0.66, -0.12 + d.z * 0.72); c.quaternion.setFromUnitVectors(V(0, 1, 0), d.add(V(0.25, 0.6, 0.1)).normalize()); c.castShadow = true; g.add(c); }
    g.add(roll(p.cloth, 0.74, 0.085));
  },
  widow(g, p) {
    const m = std(p.hair, 0.28), a = blob(0.91, 0.74, 0.98, (v) => 1 + 0.012 * Math.sin(v.x * 40), m); a.position.set(0, 0.62, -0.2); g.add(a);
    const col = new T.Mesh(new T.CylinderGeometry(1.25, 0.72, 0.95, 40, 1, true, Math.PI * 0.62, Math.PI * 0.76), std(p.cloth, 0.6, { side: T.DoubleSide })); col.position.set(0, -0.85, -0.2); col.rotation.y = Math.PI * 0; g.add(col);
  },
  horns(g, p) {
    for (const s of [-1, 1]) g.add(tube([V(s * 0.55, 0.82, 0.1), V(s * 0.86, 1.05, 0.08), V(s * 1.0, 1.38, 0.12), V(s * 0.86, 1.66, 0.22)], (t) => 0.17 * (1 - t * 0.93) * (1 + 0.05 * Math.sin(t * 60)), std('#eadfbd', 0.4), 60));
    const m = std('#3b4a1c', 0.6); for (let i = 0; i < 9; i++) { const c = new T.Mesh(new T.ConeGeometry(0.075, 0.42, 7), m); c.position.set((i - 4) * 0.035, 1.24, -0.25 + Math.sin(i * 2.1) * 0.12); c.rotation.set(Math.sin(i * 3) * 0.3, 0, (4 - i) * 0.13); c.castShadow = true; g.add(c); }
  },
  antenna(g, p) {
    for (const s of [-1, 1]) { g.add(tube([V(s * 0.28, 1.1, 0.1), V(s * 0.36, 1.4, 0.16), V(s * 0.58, 1.6, 0.26)], (t) => 0.05 * (1 - t * 0.45), std(p.skin, 0.4))); const b = blob(0.115, 0.115, 0.115, null, std(p.cloth2, 0.25, { emissive: p.cloth2, emissiveIntensity: 0.35 }), 24, 16); b.position.set(s * 0.6, 1.63, 0.27); g.add(b); }
  },
  bow(g, p) {
    const m = cloth(p.cloth, 5); for (const s of [-1, 1]) { const b = blob(0.3, 0.2, 0.13, (v) => 0.72 + 0.3 * Math.abs(v.x), m, 32, 20); b.position.set(s * 0.27, 1.27, 0.1); b.rotation.z = s * 0.28; g.add(b); }
    const k = blob(0.1, 0.11, 0.12, null, m, 20, 14); k.position.set(0, 1.24, 0.14); g.add(k);
  },
  fur(g, p) {
    const m = std(p.hair, 0.9), r = makeRng(21), geo = new T.ConeGeometry(0.17, 0.46, 9);
    for (let i = 0; i < 300; i++) { // a mane all around the face
      const a = r() * 6.283, z = r() * 1.5 - 1.05, k = Math.sqrt(Math.max(0, 1 - (z * 0.72) ** 2)), d = V(Math.cos(a) * k, Math.sin(a) * k, z * 0.6);
      if (z > 0.28) continue; const c = new T.Mesh(geo, m); c.position.set(d.x * 0.87, 0.08 + d.y * 1.02, -0.1 + z * 0.62);
      c.quaternion.setFromUnitVectors(V(0, 1, 0), d.add(V(0, -0.25, 0.32)).normalize()); c.scale.setScalar(0.85 + r() * 0.65); c.castShadow = true; g.add(c); }
  },
  crown(g, p) {
    hairCap(g, p.hair, 0.04, 8); const gold = std('#f2b632', 0.25, { metalness: 0.85 });
    const pts = []; for (let i = 0; i <= 80; i++) { const t = (i / 80) * 8 % 1; pts.push(Math.abs(t - 0.5) * 2); }
    const geo = new T.CylinderGeometry(0.72, 0.64, 0.5, 80, 1, true), q = geo.attributes.position;
    for (let i = 0; i <= 80; i++) q.setY(i, 0.02 + pts[i] * 0.3); geo.computeVertexNormals();
    const c = new T.Mesh(geo, gold); gold.side = T.DoubleSide; c.position.set(0, 1.3, -0.12); c.rotation.x = -0.1; c.castShadow = true; g.add(c);
    const rim = new T.Mesh(new T.TorusGeometry(0.655, 0.045, 10, 60), gold); rim.rotation.x = Math.PI / 2 - 0.1; rim.position.set(0, 1.07, -0.1); g.add(rim);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.39, j = blob(0.06, 0.07, 0.05, null, std(i % 2 ? '#d8344a' : '#3aa7d8', 0.12), 16, 12); j.position.set(Math.sin(a) * 0.7, 1.24 , -0.12 + Math.cos(a) * 0.7); g.add(j); }
  },
};
function hairCap(g, color, amp, freq) {
  const m = blob(0.92, 0.72, 0.99, (v) => 1 + amp * Math.sin(Math.atan2(v.x, v.z + 0.3) * freq + v.y * 3), std(color, 0.55), 96, 48); m.position.set(0, 0.68, -0.17); g.add(m);
}
/** The rolled towel band across the forehead. */
function roll(color, y, r) {
  const pts = []; for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, f = Math.cos(a); pts.push(V(Math.sin(a) * 0.86, y + 0.12 * f * f * Math.sign(f) * (f > 0 ? 1 : 0.4), -0.1 + f * 0.92)); }
  const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 120, r, 18, true), cloth(color, 1)); m.material.bumpMap.repeat.set(26, 3); m.castShadow = m.receiveShadow = true; return m;
}

export class Character {
  constructor(p, face, arrays, skin) {
    this.p = p; this.face = face; this.skin = skin;
    const g = this.group = new T.Group();
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(arrays.pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(arrays.nor, 3));
    geo.setAttribute('aInfo', new T.BufferAttribute(arrays.info, 4)); geo.setIndex(new T.BufferAttribute(arrays.idx, 1));
    const head = this.head = new T.Mesh(geo, skin.mat); head.castShadow = head.receiveShadow = true; head.frustumCulled = false; g.add(head);
    this.buildEyes(); this.buildBrows(); this.buildMouth(); this.buildBody();
    HATS[p.top](g, p);
    this.x = { blink: 0, squint: 0, brow: 0, angry: 0, smile: 0.35, open: 0, lx: 0, ly: 0 };
    this.goal = { squint: 0, brow: 0, angry: 0, smile: 0.35, open: 0 }; this.look = null; this.blinkIn = 2; this.moodT = 0;
    this.pose(0);
  }
  buildEyes() {
    const e = this.face.eye, tex = irisTexture(this.p.eye); this.eyes = [];
    const lidG = Skin.prep(new T.SphereGeometry(e.r * 1.075, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), 0.92, 0.15, 0.25);
    const rimG = Skin.prep(new T.TorusGeometry(e.r * 1.07, e.r * 0.055, 8, 48), 0.8, 0.3, 0.5); rimG.rotateX(Math.PI / 2);
    const ballG = new T.SphereGeometry(e.r, 40, 28);
    // map the iris canvas flat onto the front of the ball
    const q = ballG.attributes.position, uv = ballG.attributes.uv, k = 0.56;
    for (let i = 0; i < q.count; i++) q.getZ(i) > 0 ? uv.setXY(i, 0.5 + (q.getX(i) / e.r) * k / 0.9, 0.5 + (q.getY(i) / e.r) * k / 0.9) : uv.setXY(i, 0.01, 0.01);
    for (const s of [-1, 1]) {
      const o = new T.Group(); o.position.set(s * e.x, e.y, e.z); this.group.add(o);
      const ball = new T.Mesh(ballG, new T.MeshPhysicalMaterial({ map: tex, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 })); ball.receiveShadow = true; o.add(ball);
      const up = new T.Mesh(lidG, this.skin.mat); up.add(new T.Mesh(rimG, this.skin.mat)); up.castShadow = true;
      const lo = new T.Mesh(lidG, this.skin.mat); lo.add(new T.Mesh(rimG, this.skin.mat)); up.scale.setScalar(1.012); o.add(up, lo);
      this.eyes.push({ s, ball, up, lo });
    }
    if (this.p.glasses) { // pushed up onto the forehead, out of the way
      const m = std(this.p.glasses, 0.25); const gl = new T.Group();
      for (const s of [-1, 1]) { const r = new T.Mesh(new T.TorusGeometry(0.2, 0.028, 10, 40), m); r.position.x = s * 0.27; r.scale.y = 0.8; gl.add(r); }
      const b = new T.Mesh(new T.TorusGeometry(0.08, 0.022, 8, 20, Math.PI), m); gl.add(b); gl.position.set(0, 1.06, 0.78); gl.rotation.x = -0.75; gl.traverse((o) => { o.castShadow = true; }); this.group.add(gl);
    }
  }
  buildBrows() {
    const f = this.face, m = std(this.p.brow, 0.8); this.brows = [];
    const big = this.p.brow === '#ffffff' ? 1.6 : 1;
    for (const s of [-1, 1]) {
      const pts = [0.1, 0.22, 0.34, 0.46, 0.55].map((x, i) => { const y = 0.45 + [0, 0.035, 0.045, 0.025, -0.03][i], q = f.raycast([x * s, y, 4], [0, 0, -1]) || [x * s, y, 0.7]; return V(q[0] - s * 0.33, q[1] - 0.45, q[2] - 0.8 + 0.012); });
      const b = tube(pts, (t) => 0.052 * big * Math.pow(Math.sin(Math.PI * (0.12 + t * 0.84)), 0.6), m, 24); b.castShadow = false;
      const o = new T.Group(); o.position.set(s * 0.33, 0.45, 0.8); o.add(b); this.group.add(o); this.brows.push({ s, o });
    }
  }
  buildMouth() {
    const f = this.face, N = this.mN = 26, y0 = f.mouthY; this.mouthW = 0.235;
    // height map of the muzzle, so the lips can move without marching the field again
    const G = this.mGrid = { x0: -0.36, y0: y0 - 0.27, w: 25, h: 19, dx: 0.03, dy: 0.03, z: null };
    G.z = new Float32Array(G.w * G.h); for (let j = 0; j < G.h; j++) for (let i = 0; i < G.w; i++) { const q = f.raycast([G.x0 + i * G.dx, G.y0 + j * G.dy, 1.2], [0, 0, -1]); G.z[j * G.w + i] = q ? q[2] : 0.6; }
    this.sides = 9; const S = this.sides, mk = (n, idx, mat) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setIndex(idx); const m = new T.Mesh(g, mat); m.frustumCulled = false; this.group.add(m); return m; };
    const idx = []; for (let l = 0; l < 2; l++) for (let i = 0; i < N - 1; i++) for (let j = 0; j < S; j++) { const o = l * N * S, a = o + i * S + j, b = o + i * S + ((j + 1) % S); idx.push(a, a + S, b, b, a + S, b + S); }
    this.lips = mk(N * S * 2, idx, std(this.p.lip, 0.42)); this.lips.receiveShadow = true;
    const strip = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; strip.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const basic = (c) => new T.MeshStandardMaterial({ color: c, roughness: 0.6, side: T.DoubleSide });
    this.cavity = mk(N * 2, strip, basic('#3a0f14')); this.teeth = mk(N * 2, strip, basic('#fff8ea')); this.tongue = mk(N * 2, strip, basic('#d9606a'));
    this.extra = [];
    if (this.p.tusks || this.p.fangs) for (const s of [-1, 1]) { const c = new T.Mesh(new T.ConeGeometry(this.p.tusks ? 0.045 : 0.026, this.p.tusks ? 0.19 : 0.1, 12), std('#fff6dc', 0.3)); c.castShadow = true; this.group.add(c); this.extra.push({ s, c }); }
    if (this.p.moustache) for (const s of [-1, 1]) { const y = y0 + 0.12, at = (x, dy) => V(s * x, y + dy, this.mz(s * x, y + dy) + 0.05); this.group.add(tube([at(0.02, 0.02), at(0.13, 0.01), at(0.25, -0.03), V(s * 0.4, y + 0.02, 0.78), V(s * 0.46, y + 0.14, 0.76)], (t) => 0.075 * Math.pow(1 - t, 0.55) + 0.008, std(this.p.moustache, 0.7), 36)); }
  }
  mz(x, y) {
    const G = this.mGrid, u = clamp((x - G.x0) / G.dx, 0, G.w - 1.001), v = clamp((y - G.y0) / G.dy, 0, G.h - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, z = G.z, o = j * G.w + i;
    return lerp(lerp(z[o], z[o + 1], a), lerp(z[o + G.w], z[o + G.w + 1], a), b);
  }
  poseMouth() {
    const N = this.mN, S = this.sides, X = this.x, y0 = this.face.mouthY, W = this.mouthW * (1 + 0.16 * X.smile - 0.22 * X.open);
    const L = this.lips.geometry.attributes.position, C = this.cavity.geometry.attributes.position, Z = this.teeth.geometry.attributes.position, G = this.tongue.geometry.attributes.position;
    for (let i = 0; i < N; i++) {
      const t = (i / (N - 1)) * 2 - 1, k = 1 - t * t, x = t * W, c = y0 + X.smile * (t * t - 0.45) * 0.1, bow = 0.012 * Math.cos(t * 7) * k;
      const yu = c + 0.014 + X.open * 0.075 * Math.sqrt(k) + bow * 0.5, yl = c - 0.014 - X.open * 0.16 * Math.sqrt(k);
      const r = 0.012 + 0.026 * Math.pow(k, 0.55);
      for (let l = 0; l < 2; l++) { const yy = l ? yl - r * 0.4 : yu + r * 0.35, zz = this.mz(x, yy) + r * 0.12, rr = r * (l ? 1.12 : 0.95);
        for (let j = 0; j < S; j++) { const a = (j / S) * 6.283; L.setXYZ(l * N * S + i * S + j, x, yy + Math.sin(a) * rr * 0.85, zz + Math.cos(a) * rr); } }
      const zi = this.mz(x, c) + 0.005, th = yu - Math.min(0.05, (yu - yl) * 0.42);
      C.setXYZ(i * 2, x, yu, zi); C.setXYZ(i * 2 + 1, x, yl, zi); Z.setXYZ(i * 2, x * 0.93, yu, zi + 0.004); Z.setXYZ(i * 2 + 1, x * 0.93, th, zi + 0.004);
      const tg = yl + X.open * 0.075 * Math.pow(k, 0.8); G.setXYZ(i * 2, x * 0.72, tg, zi + 0.003); G.setXYZ(i * 2 + 1, x * 0.72, yl, zi + 0.003);
    }
    for (const a of [L, C, Z, G]) a.needsUpdate = true;
    for (const m of [this.lips, this.cavity, this.teeth, this.tongue]) m.geometry.computeVertexNormals();
    for (const { s, c } of this.extra) { const x = s * W * (this.p.tusks ? 0.62 : 0.4); if (this.p.tusks) { const y = y0 - X.open * 0.1 + 0.075; c.position.set(x, y, this.mz(x, y) + 0.05); c.rotation.set(-0.1, 0, -s * 0.16); } else { const y = y0 + X.open * 0.06 - 0.045; c.position.set(x, y, this.mz(x, y) + 0.035); c.rotation.set(Math.PI, 0, 0); } }
  }
  buildBody() {
    const p = this.p, g = this.group, skin = this.skin.mat;
    // ears
    for (const s of [-1, 1]) {
      const e = new T.Group(); e.position.set(s * 0.87, 0.06, -0.06);
      if (p.ear === 'round') { const a = blob(0.1, 0.23, 0.17, (v) => 1 - 0.28 * Math.exp(-((v.y + 0.1) ** 2 + (v.z - 0.15) ** 2) * 5) * (v.x * s > 0 ? 1 : 0), skin, 36, 26); Skin.prep(a.geometry, 0.85, 0.75, 0.5); e.add(a); e.rotation.y = -s * 0.35; }
      else if (p.ear === 'flop') { const a = blob(0.09, 0.36, 0.22, (v) => 1 - 0.25 * Math.max(0, v.y), skin, 36, 26); Skin.prep(a.geometry, 0.9, 0.8, 0.5); a.position.set(s * 0.05, 0.42, 0.1); a.rotation.set(0.35, 0, -s * 0.75); e.add(a); }
      else { const long = p.ear === 'fin' ? 0.3 : 0.44, a = blob(long, 0.19, 0.09, (v) => { const o = v.x * s; return o > 0 ? 1 - 0.0 * o : 1; }, skin, 44, 26); const q = a.geometry.attributes.position; for (let i = 0; i < q.count; i++) { const o = Math.max(0, (q.getX(i) * s) / long); q.setY(i, q.getY(i) * (1 - o * 0.55) + o * o * (p.ear === 'fin' ? 0.02 : 0.2)); } a.geometry.computeVertexNormals(); Skin.prep(a.geometry, 0.9, 0.8, 0.45); a.position.x = s * 0.12; a.rotation.y = -s * -0.3; e.add(a); }
      e.traverse((o) => { o.castShadow = true; }); g.add(e);
    }
    const neck = new T.Mesh(Skin.prep(new T.CylinderGeometry(0.46, 0.56, 0.9, 40, 1), 0.55, 0.05, 0), skin); neck.position.set(0, -1.18, -0.16); neck.receiveShadow = true; g.add(neck);
    const robe = blob(1.72, 0.86, 0.82, (v) => 1 + 0.018 * Math.sin(v.x * 14 + v.z * 5), cloth(p.cloth, 12), 72, 40); robe.position.set(0, -2.12, -0.3); g.add(robe);
    const pts = []; for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283; pts.push(V(Math.sin(a) * 0.6, -1.36 - 0.2 * Math.max(0, Math.cos(a)), -0.18 + Math.cos(a) * 0.5)); }
    const col = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 80, 0.13, 14, true), cloth(p.cloth2, 1)); col.material.bumpMap.repeat.set(18, 3); col.castShadow = col.receiveShadow = true; g.add(col);
  }
  /** mood: calm | wince | ouch | happy | bliss */
  mood(name, t = 0.6) {
    const M = { calm: [0, 0, 0, 0.35, 0], wince: [0.42, 0.1, 0.55, -0.25, 0.12], ouch: [0.75, 0.25, 1, -0.8, 1], happy: [0.18, 0.55, 0, 1, 0.42], bliss: [0.95, 0.4, 0, 1, 0.1], wow: [-0.28, 1, 0, 0.15, 0.75] }[name];
    this.moodT = t; this.goal = { squint: M[0], brow: M[1], angry: M[2], smile: M[3], open: M[4] };
  }
  update(dt, time, look) {
    this.moodT -= dt; if (this.moodT <= 0) this.mood('calm', 1e9);
    const X = this.x, G = this.goal; for (const k in G) X[k] = damp(X[k], G[k], k === 'open' ? 14 : 11, dt);
    this.blinkIn -= dt; if (this.blinkIn < -0.16) this.blinkIn = 1.6 + Math.random() * 3.4;
    X.blink = this.blinkIn < 0 ? Math.sin((-this.blinkIn / 0.16) * Math.PI) : 0;
    const lx = look ? clamp(look[0] * 0.5, -0.5, 0.5) : Math.sin(time * 0.4) * 0.2, ly = look ? clamp((look[1] - 0.15) * 0.45, -0.42, 0.3) : Math.sin(time * 0.31) * 0.08;
    X.lx = damp(X.lx, lx, 12, dt); X.ly = damp(X.ly, ly, 12, dt);
    this.pose(time);
  }
  pose() {
    const X = this.x;
    for (const e of this.eyes) {
      const cross = look2(X.lx, e.s); e.ball.rotation.set(-X.ly, cross, 0);
      const c = clamp(X.squint + X.blink * (1 - X.squint), -0.3, 1);
      e.up.rotation.x = lerp(-0.68 - X.ly * 0.35, 0.3, c); e.lo.rotation.x = Math.PI + lerp(0.82, 0.24, clamp(c * 0.45 + X.squint * 0.5));
      e.up.rotation.z = -e.s * X.angry * 0.22;
    }
    for (const b of this.brows) { b.o.position.y = 0.45 + X.brow * 0.075 - X.angry * 0.05; b.o.rotation.z = b.s * X.angry * 0.3 - b.s * X.brow * 0.08; b.o.position.z = 0.8 + X.angry * 0.02 + X.brow * -0.012; }
    this.poseMouth();
  }
  dispose() { this.group.traverse((o) => { o.geometry?.dispose(); if (o.material && o.material !== this.skin.mat) { o.material.map?.dispose(); o.material.bumpMap?.dispose(); o.material.dispose(); } }); }
}
const look2 = (lx, s) => lx - s * Math.max(0, 0.16 - Math.abs(lx) * 0.3); // slightly cross-eyed at the nose
