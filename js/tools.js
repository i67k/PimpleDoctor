// The instruments. Every tool is modelled in the same frame: the working tip
// is the origin, +z leaves the skin, +x is where the handle points.
import * as T from '../vendor/three.min.js';
import { clamp, damp, lerp, smooth } from './util.js';

const Q = new T.Quaternion(), Z = new T.Vector3(0, 0, 1);
const V = (x, y, z) => new T.Vector3(x, y, z), UP = V(0, 1, 0), M = new T.Matrix4(), X = V(), Y = V(), D = V();
const lathe = (pts, seg = 48) => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(Math.max(r, 1e-4), y)), seg);
const memo = {}; const once = (k, f) => (memo[k] ||= f());
/** Skin reaction per tool: ring radius, ring dent, lift in the middle. */
export const PRESS = { hand: [0.074, 0.032, 0.036], steam: [0.05, 0, 0], strip: [0.05, 0, 0], wipe: [0.11, 0.006, -0.02], cream: [0.05, 0.004, -0.012], vac: [0.05, 0.02, 0.03], loop: [0.056, 0.04, 0.026], pin: [0.03, 0, -0.022], twz: [0.05, 0, 0.012] };

/** A finger in a thin glove: tip at the origin, bending away from the skin (+z) at both joints. */
const fingerGeo = () => {
  const R = 64, N = 104, L = 1.05, bump = (y, c, w) => Math.exp(-(((y - c) / w) ** 2)), P = [], F = [], I = []; let cy = 0, cz = 0, py = 0;
  for (let j = 0; j <= N; j++) {
    const y = Math.pow(j / N, 1.3) * L, th = 0.34 * smooth(0.17, 0.33, y) + 0.3 * smooth(0.46, 0.66, y), d = y - py; cy += Math.cos(th) * d; cz += Math.sin(th) * d; py = y;
    const dome = y < 0.085 ? Math.sqrt(Math.max(0, 1 - ((0.085 - y) / 0.085) ** 2)) : 1, r = dome * (0.072 + 0.017 * smooth(0.02, 0.6, y) + 0.004 * bump(y, 0.25, 0.06) + 0.006 * bump(y, 0.56, 0.09) - 0.003 * bump(y, 0.17, 0.04));
    for (let i = 0; i <= R; i++) {
      const a = (i / R) * 6.28318, c = Math.cos(a), s = Math.sin(a), up = Math.abs(a - 1.5708), pad = Math.max(0, -s) * 0.012 * bump(y, 0.1, 0.07); // soft pad below
      const nail = smooth(0.78, 0.66, up) * smooth(0.018, 0.026, y) * smooth(0.136, 0.124, y + up * up * 0.03), crease = 0.0011 * Math.sin(y * 150) * (bump(y, 0.25, 0.028) + bump(y, 0.56, 0.045)) * (0.4 + 0.6 * Math.max(0, s));
      const q = r + (pad + nail * 0.0042 - 0.006 * Math.max(0, s) * bump(y, 0.07, 0.05) + crease + 0.0007 * Math.sin(y * 38 + a * 2)) * dome; P.push(c * q * 1.05, cy - Math.sin(th) * s * q * 0.92, cz + Math.cos(th) * s * q * 0.92); F.push(y / L);
    }
    if (j < N) for (let i = 0; i < R; i++) { const k = j * (R + 1) + i; I.push(k, k + R + 1, k + 1, k + 1, k + R + 1, k + R + 2); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aF', new T.Float32BufferAttribute(F, 1)); g.setIndex(I); g.computeVertexNormals(); return g;
};

/** A tapered flat bar along a path, for tweezers. */
function blade(path) { // [y, x, width, thickness]
  const P = [], I = [], n = path.length; path.forEach(([y, x, w, t]) => { for (const [a, b] of [[-1, -1], [-0.8, 1], [0.8, 1], [1, -1]]) P.push(x + (b * t) / 2, y, (a * w) / 2); });
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4); I.push(a, b, a + 4, b, b + 4, a + 4); } I.push(0, 2, 1, 0, 3, 2); const e = (n - 1) * 4; I.push(e, e + 1, e + 2, e, e + 2, e + 3);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); const f = g.toNonIndexed(); f.computeVertexNormals(); return f;
}

export class Tool {
  constructor(parent, color) {
    const g = this.g = new T.Group(); g.visible = false; parent.add(g); this.own = [];
    const mat = (o, K = T.MeshPhysicalMaterial) => { const m = new K(o); this.own.push(m); return m; };
    const steel = mat({ color: '#d3d7da', metalness: 1, roughness: 0.2, envMapIntensity: 2.1 }), dark = mat({ color: '#8d9296', metalness: 1, roughness: 0.38, envMapIntensity: 1.8 });
    const paint = this.paint = mat({ color, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }), white = mat({ color: '#f1f1ee', roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 });
    const glass = mat({ color: '#cfe3e4', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.36, side: T.DoubleSide, depthWrite: false, envMapIntensity: 3, specularIntensity: 1 });
    this.goo = mat({ color: '#e9cf8e', roughness: 0.35 }); this.led = new T.MeshBasicMaterial({ color: '#8ff5dc', toneMapped: false }); this.own.push(this.led);
    const add = (p, geo, m, shadow = true) => { const q = new T.Mesh(geo, m); q.castShadow = shadow; q.receiveShadow = shadow; q.frustumCulled = false; p.add(q); return q; };
    const handle = (deg, at = [0, 0, 0]) => { const h = new T.Group(), a = (deg * Math.PI) / 180; h.quaternion.setFromUnitVectors(UP, D.set(Math.cos(a), 0, Math.sin(a))); h.position.set(...at); return h; };
    this.k = {};
    { // two gloved fingertips: while aiming only a fine ring shows, the fingers come in when you press
      const t = this.k.hand = new T.Group(); const aim = this.aim = mat({ color: '#ffffff', transparent: true, opacity: 0.85, toneMapped: false }, T.MeshBasicMaterial); add(t, once('aim', () => new T.TorusGeometry(0.062, 0.0026, 8, 56)), aim, false).position.z = 0.012;
      const m = mat({ color: new T.Color(color).lerp(new T.Color('#e6eef0'), 0.5), roughness: 0.6, clearcoat: 0.12, clearcoatRoughness: 0.5, envMapIntensity: 0.75, transparent: true }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aF; varying float vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=aF;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vF;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a*=smoothstep(.98,.42,vF);'); };
      this.fing = new T.Group(); parent.add(this.fing); this.fing.visible = false; for (const s of [-1, 1]) { const f = add(this.fing, once('fin', fingerGeo), m); f.renderOrder = 5; f.receiveShadow = false; f.userData.s = s; }
    }

    { // pore vacuum: angled glass nozzle, collecting chamber, white body
      const t = this.k.vac = new T.Group(), n = new T.Group(); n.rotation.x = Math.PI / 2; t.add(n); // nozzle stands on the skin
      add(n, once('noz', () => lathe([[0.046, 0], [0.052, -0.002], [0.055, 0.004], [0.052, 0.012], [0.05, 0.05], [0.055, 0.09], [0.064, 0.125], [0.066, 0.15]])), glass, false).renderOrder = 6;
      add(n, once('lip', () => new T.TorusGeometry(0.05, 0.0048, 14, 56).rotateX(Math.PI / 2)), white);
      const b = handle(34, [0, 0, 0.16]); t.add(b); b.scale.setScalar(0.8); add(b, once('elb', () => new T.SphereGeometry(0.066, 36, 24)), white);
      add(b, once('col', () => lathe([[0.05, 0.02], [0.076, 0.045], [0.08, 0.06], [0.08, 0.085], [0.074, 0.1]])), steel);
      add(b, once('cha', () => lathe([[0.072, 0.09], [0.079, 0.1], [0.082, 0.13], [0.082, 0.225], [0.077, 0.25]])), glass, false).renderOrder = 6;
      this.fillMesh = add(b, once('goo', () => lathe([[0, 0], [0.066, 0.002], [0.072, 0.03], [0.072, 0.92], [0.05, 0.985], [0, 1]], 28)), this.goo); this.fillMesh.position.y = 0.102;
      add(b, once('fil', () => lathe([[0.03, 0.2], [0.034, 0.205], [0.034, 0.25]], 24)), dark);
      add(b, once('bod', () => lathe([[0.076, 0.235], [0.086, 0.242], [0.09, 0.26], [0.091, 0.4], [0.082, 0.62], [0.08, 0.8], [0.088, 1.0], [0.09, 1.1], [0.08, 1.17], [0.05, 1.205], [0, 1.215]])), white);
      add(b, once('bnd', () => lathe([[0.0905, 0.29], [0.0935, 0.295], [0.094, 0.33], [0.0912, 0.335]])), paint);
      this.ledMesh = add(b, once('ldr', () => new T.TorusGeometry(0.0915, 0.003, 10, 56).rotateX(Math.PI / 2).translate(0, 0.365, 0)), this.led, false);
      const bt = add(b, once('btn', () => new T.CapsuleGeometry(0.018, 0.07, 8, 20)), paint); bt.position.set(-0.081, 0.52, 0); bt.scale.set(0.55, 1, 1);
    }
    { // comedone extractor: flat wire loop on a knurled steel handle
      const t = this.k.loop = new T.Group(); const l = this.wire = add(t, once('loop', () => new T.TorusGeometry(0.05, 0.0062, 16, 64)), steel); l.scale.set(1.12, 1, 1); l.position.z = 0.006;
      const neck = new T.CatmullRomCurve3([V(0.05, 0, 0.008), V(0.068, 0, 0.03), V(0.092, 0, 0.075), V(0.135, 0, 0.14), V(0.185, 0, 0.205)]); add(t, once('neck', () => new T.TubeGeometry(neck, 30, 0.0072, 14)), steel);
      const b = handle(52, [0.182, 0, 0.201]); t.add(b);
      add(b, once('hnd', () => { const p = [[0.0072, 0], [0.012, 0.03], [0.026, 0.07]]; for (let i = 0; i <= 90; i++) { const y = 0.08 + i * 0.006; p.push([0.0285 + (i % 2 ? 0.0024 : 0) * smooth(0, 6, i) * smooth(90, 84, i), y]); } p.push([0.028, 0.64], [0.02, 0.68], [0.014, 0.78], [0.012, 0.86], [0.0145, 0.92], [0.0145, 1.02], [0, 1.03]); return lathe(p, 40); }), steel);
      add(b, once('hrg', () => lathe([[0.0295, 0.575], [0.033, 0.58], [0.033, 0.625], [0.0295, 0.63]], 40)), paint);
    }
    { // lancet
      const t = this.k.pin = new T.Group(), b = handle(47); t.add(b);
      add(b, once('ndl', () => lathe([[0.0004, 0], [0.0022, 0.03], [0.0058, 0.1], [0.0062, 0.22], [0.011, 0.24], [0.012, 0.29], [0.019, 0.31]], 24)), steel);
      add(b, once('nhd', () => { const p = [[0.018, 0.305], [0.026, 0.33]]; for (let i = 0; i <= 40; i++) p.push([0.028 + (i % 2 ? 0.0022 : 0), 0.35 + i * 0.007]); p.push([0.03, 0.66], [0.026, 0.9], [0.031, 1.15], [0.024, 1.2], [0, 1.21]); return lathe(p, 36); }), dark);
      add(b, once('nrg', () => lathe([[0.029, 0.655], [0.0335, 0.66], [0.033, 0.74], [0.0285, 0.75]], 36)), paint);
    }
    { // tweezers: two lacquered arms with bare steel tips
      const t = this.k.twz = new T.Group(), b = handle(43); t.add(b); const L = 1.12; this.arms = [1, -1].map((s) => { const a = new T.Group(); a.position.y = L; b.add(a);
        const arc = (y) => 0.052 * Math.sin(Math.PI * Math.pow(y / L, 0.72)) + 0.004, seg = (y0, y1, n) => Array.from({ length: n + 1 }, (_, i) => { const y = lerp(y0, y1, i / n); return [y - L, arc(y), lerp(0.017, 0.062, smooth(0, 0.42, y)) * (1 - 0.25 * smooth(0.8, L, y)), 0.011]; });
        const tip = add(a, once('ttip', () => blade(seg(0, 0.24, 10))), steel), arm = add(a, once('tarm', () => blade(seg(0.24, L, 30))), paint); tip.rotation.y = arm.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; a.userData.s = s; return a; });
    }
    { // facial steamer: held a little off the skin
      const t = this.k.steam = new T.Group(), b = handle(38, [0.07, 0, 0.14]); t.add(b); b.scale.setScalar(0.68);
      add(b, once('sno', () => lathe([[0.03, 0], [0.045, 0.0], [0.05, 0.01], [0.05, 0.07], [0.075, 0.13], [0.1, 0.2], [0.112, 0.26]])), white); add(b, once('sri', () => new T.TorusGeometry(0.038, 0.009, 14, 40).rotateX(Math.PI / 2)), steel);
      add(b, once('sbo', () => lathe([[0.112, 0.26], [0.13, 0.32], [0.135, 0.6], [0.128, 0.95], [0.11, 1.15], [0, 1.18]])), white); add(b, once('sbn', () => lathe([[0.1155, 0.262], [0.121, 0.27], [0.128, 0.3], [0.124, 0.305]])), paint);
    }
    { // folded gauze pad, flat on the skin
      const t = this.k.wipe = new T.Group(), g0 = once('gau', () => { const g = new T.BoxGeometry(0.27, 0.2, 0.034, 36, 26, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), e = Math.max(Math.abs(x) / 0.135, Math.abs(y) / 0.1); p.setZ(i, (z * (1 - 0.55 * smooth(0.82, 1, e)) + 0.018) + 0.006 * Math.sin(x * 31 + y * 9) * Math.cos(y * 37) + 0.11 * smooth(0.02, 0.15, x) ** 2); p.setY(i, y * (1 + 0.05 * Math.sin(x * 40))); } g.computeVertexNormals(); return g; });
      const c = once('gtx', () => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 128; i += 8) { x.fillStyle = 'rgba(120,130,130,.32)'; x.fillRect(i, 0, 3, 128); x.fillRect(0, i, 128, 3); } const q = new T.CanvasTexture(c); q.wrapS = q.wrapT = T.RepeatWrapping; q.repeat.set(3.4, 2.5); q.colorSpace = T.SRGBColorSpace; return q; });
      this.gauze = mat({ color: '#ffffff', map: c, bumpMap: c, bumpScale: 1.4, roughness: 0.95 }, T.MeshStandardMaterial); add(t, g0, this.gauze); t.position.z = 0.004;
    }
    { // silicone spatula with a dab of cream
      const t = this.k.cream = new T.Group(), b = handle(40); t.add(b); const bl = add(b, once('spa', () => { const g = new T.SphereGeometry(1, 32, 20); g.scale(0.042, 0.115, 0.011).translate(0, 0.105, 0); return g; }), paint); bl.rotation.y = Math.PI / 2;
      add(b, once('sph', () => lathe([[0.012, 0.19], [0.016, 0.24], [0.014, 0.4], [0.019, 0.75], [0.021, 1.0], [0.012, 1.06], [0, 1.065]])), steel); const d = add(b, once('dab', () => { const g = new T.SphereGeometry(1, 28, 18), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)); const k = 1 + 0.12 * Math.sin(a * 3 + y * 5); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.scale(0.017, 0.055, 0.033).translate(-0.012, 0.058, 0); g.computeVertexNormals(); return g; }), mat({ color: '#fdfbf5', roughness: 0.28, clearcoat: 0.5 })); d.castShadow = false;
    }
    { // a pore strip between the fingers of the clip
      const t = this.k.strip = new T.Group(); const p = add(t, once('stp', () => { const g = new T.PlaneGeometry(0.34, 0.17, 28, 8), q = g.attributes.position; for (let i = 0; i < q.count; i++) q.setZ(i, 0.05 + q.getX(i) ** 2 * 1.1); g.computeVertexNormals(); return g; }), mat({ color: '#f5f6f3', roughness: 0.8, side: T.DoubleSide }, T.MeshStandardMaterial)); p.position.x = 0.1; p.castShadow = false; this.pad = p;
      const b = handle(43, [0.26, 0, 0.06]); t.add(b); add(b, once('clp', () => lathe([[0.006, 0], [0.013, 0.01], [0.015, 0.12], [0.012, 0.6], [0.016, 0.9], [0, 0.91]], 24)), steel);
    }
    for (const t of Object.values(this.k)) t.traverse((m) => { if (m.isMesh && m.castShadow) { m.geometry.computeBoundingSphere(); const s = m.geometry.boundingSphere; if (s.center.length() + s.radius > 0.32) m.castShadow = false; } }); // long handles would paint stripes over the face
    for (const t of Object.values(this.k)) { t.visible = false; g.add(t); }
    this.kind = 'loop'; this.pos = V(0, 0, 1.3); this.n = V(0, 0, 1); this.off = V(); this.press = 0; this.lift = 0.1; this.scale = 0; this.pull = 0; this.fill = 0; this.t = 0; this.swap = 0; this.dir = V(0.7, -0.7, 0); this.goal = null; this.gn = V(0, 0, 1); this.down = false; this.k.loop.visible = true; this.hold = 0;
  }
  set(kind) { if (kind === this.kind || !this.k[kind]) return; this.k[this.kind].visible = false; this.kind = kind; this.k[kind].visible = true; this.swap = 1; }
  /** Where sucked-in or pulled matter goes. */
  mouth(out) { return out.copy(this.g.position).addScaledVector(this.n, this.kind === 'vac' ? 0.13 : 0.02); }
  /** target: head-space point + normal; right/up: screen axes in head space; touch: handle points up, away from the finger. */
  update(dt, target, normal, down, right, up, touch) {
    this.t += dt; const show = !!target; this.scale = damp(this.scale, show ? 1 : 0, show ? 34 : 20, dt); if (this.scale < 0.12) this.swap = 0; this.g.visible = this.scale > 0.04; this.swap = damp(this.swap, 0, 13, dt);
    if (target) { if (this.scale < 0.12) { this.pos.copy(target); this.n.copy(normal); } else { this.pos.lerp(target, 1 - Math.exp(-46 * dt)); this.n.lerp(normal, 1 - Math.exp(-14 * dt)).normalize(); } }
    const tilt = { hand: 0, wipe: 0, strip: 0.2, vac: 0.45, loop: 0.72 }[this.kind] ?? 0.75; this.face ||= V(0, 0, 1); this.face.crossVectors(right, up).multiplyScalar(tilt).addScaledVector(this.n, 1 - tilt).normalize(); // lean towards the player
    this.press = damp(this.press, down ? 1 : 0, down ? 15 : 18, dt); this.lift = damp(this.lift, down ? 0 : { hand: 0, pin: 0.022, steam: 0.16 }[this.kind] ?? 0.035, 20, dt); if (this.kind === 'steam') this.lift = 0.16;
    D.copy(right).multiplyScalar(0.74).addScaledVector(up, touch ? 0.72 : -0.66); this.dir.lerp(D, 1 - Math.exp(-10 * dt));
    X.copy(this.dir).addScaledVector(this.face, -this.dir.dot(this.face)).normalize(); Y.crossVectors(this.face, X); this.g.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, this.face));
    this.g.position.copy(this.pos).add(this.off).addScaledVector(this.n, this.lift + this.swap * 0.25 + this.pull * (this.len || 0.2) - (this.kind === 'pin' ? 0.02 * this.press : 0)).addScaledVector(X, this.swap * 0.3); this.g.scale.setScalar(this.scale);
    const pinch = this.kind === 'hand' && this.scale > 0.04 && this.press > 0.03; this.fing.visible = pinch; this.aim.opacity = 0.85 * (1 - this.press);
    if (pinch) { const S = this.side ||= V(), gap = lerp(0.2, 0.079, this.press); S.copy(right).addScaledVector(this.n, -right.dot(this.n)).normalize(); this.fing.scale.setScalar(1);
      for (const m of this.fing.children) { const s = m.userData.s; m.position.copy(this.pos).add(this.off).addScaledVector(S, s * gap).addScaledVector(this.n, lerp(0.09, -0.018, this.press)); X.crossVectors(right, up); Y.copy(X).multiplyScalar(0.42).addScaledVector(this.n, 0.18).addScaledVector(S, s * 0.62).addScaledVector(up, -0.95).normalize(); D.copy(X).add(this.n).addScaledVector(S, -s * 0.15); D.addScaledVector(Y, -D.dot(Y)).normalize(); X.crossVectors(Y, D); m.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, D)); m.scale.setScalar(Math.min(1, this.press * 2.5) * 0.92); } }
    if (this.kind === 'loop') this.wire.quaternion.copy(this.g.quaternion).invert().multiply(Q.setFromUnitVectors(Z, D.copy(this.n).lerp(this.face, 0.25).normalize())); // the wire itself lies flat
    if (this.kind === 'twz') for (const a of this.arms) a.rotation.x = a.userData.s * lerp(0.042, 0.0015, this.press);
    if (this.kind === 'vac') { const j = this.press * 0.0016; this.g.position.x += Math.sin(this.t * 190) * j; this.g.position.y += Math.cos(this.t * 173) * j; this.led.color.set('#8ff5dc').multiplyScalar(0.55 + this.press * (0.8 + 0.25 * Math.sin(this.t * 14))); this.fillMesh.visible = this.fill > 0.01; this.fillMesh.scale.set(1, Math.max(0.01, 0.13 * clamp(this.fill)), 1); }
  }
  dispose() { this.g.removeFromParent(); this.fing.removeFromParent(); for (const m of this.own) m.dispose(); }
}
