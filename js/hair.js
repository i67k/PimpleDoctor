// Hair made of thousands of thin ribbons, rooted on the scanned scalp.
import * as T from '../vendor/three.min.js';
import { clamp, lerp, makeRng, smooth } from './util.js';

/** Material for ribbons: soft anisotropic look, darker roots. */
export function hairMaterial(color, rough = 0.5) {
  const m = new T.MeshStandardMaterial({ color, roughness: rough, side: T.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aH; attribute vec3 aTan; varying vec2 vH; varying vec3 vTan;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH=aH; vTan=normalMatrix*aTan;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vH; varying vec3 vTan;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection=1.0; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb*=(.62+.76*vH.y)*mix(.42,1.12,smoothstep(0.0,.7,vH.x));')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 tg=normalize(vTan); vec3 H=normalize(directionalLights[0].direction+geometryViewDir); float th=dot(tg,H); float sp=pow(max(0.0,1.0-th*th),38.0); float sp2=pow(max(0.0,1.0-pow(dot(normalize(tg+normal*.22),H),2.0)),12.0);
          reflectedLight.directSpecular=(vec3(.20)*sp+diffuseColor.rgb*.55*sp2)*directionalLights[0].color*.42*smoothstep(-.3,.5,dot(normal,directionalLights[0].direction))*smoothstep(0.05,.5,vH.x); reflectedLight.indirectSpecular*=.25*vH.x; }`);
  }; return m;
}
/** strands: [{p:[[x,y,z],...], n:[x,y,z], w, r}] -> ribbon geometry facing the viewer from the front */
export function ribbons(strands, seg) {
  const N = strands.length, V = N * (seg + 1) * 2, P = new Float32Array(V * 3), O = new Float32Array(V * 3), H = new Float32Array(V * 2), A = new Float32Array(V * 3), I = new Uint32Array(N * seg * 6); let o = 0, q = 0;
  for (const s of strands) for (let i = 0; i <= seg; i++) {
    const a = s.p[Math.max(0, i - 1)], b = s.p[Math.min(seg, i + 1)], c = s.p[i]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    let sx = ty * s.n[2] - tz * s.n[1], sy = tz * s.n[0] - tx * s.n[2], sz = tx * s.n[1] - ty * s.n[0]; const k = Math.hypot(sx, sy, sz) || 1, w = (s.w * Math.pow(1 - i / seg, 0.6) + 0.0004) / k; sx *= w; sy *= w; sz *= w;
    for (const e of [-1, 1]) { P.set([c[0] + sx * e, c[1] + sy * e, c[2] + sz * e], o * 3); const b1 = 0.45 * e / (w || 1); O.set([s.n[0] + sx * b1, s.n[1] + sy * b1, s.n[2] + sz * b1], o * 3); H.set([i / seg, s.r], o * 2); A.set([tx, ty, tz], o * 3); o++; }
    if (i < seg) { const v = o - 2; I.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], q); q += 6; }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(O, 3)); g.setAttribute('aH', new T.BufferAttribute(H, 2)); g.setAttribute('aTan', new T.BufferAttribute(A, 3)); g.setIndex(new T.BufferAttribute(I, 1)); return g;
}
/** Signed distance (upwards) to the hair line, same curve as in the skin shader. */
const above = (x, y, z) => { const ax = Math.abs(x), line = lerp(lerp(-0.45, 0.5, smooth(-0.55, -0.2, z)), 1.03 - 0.35 * Math.pow(ax / 0.8, 3), smooth(0, 0.42, z)); return y - line; };

/** Line-up of the boxer cut: straight forehead, square corners. */
const lineup = (x, y, z) => Math.max(y - 0.97, Math.min(0.3 - z, y - lerp(-0.35, 0.3, smooth(-0.7, -0.3, z))));

export function buildHair(style, color, d, rest, tri, hat) {
  const rng = makeRng(77), pos = d.pos, nor = d.nor, cand = [], area = []; let sum = 0;
  for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [tri[t] * 3, tri[t + 1] * 3, tri[t + 2] * 3], x = rest[a], y = rest[a + 1], z = rest[a + 2]; const s = style === 'boxer' ? Math.min(lineup(x, y, z) - 0.012, y - 0.5) : above(x, y, z); if (s < (style === 'boxer' ? 0 : -0.01) || Math.abs(x) > 0.94 || (Math.abs(x) > 0.87 && y < 0.5 && z > -0.72)) continue; if (y < -0.12 || (Math.abs(x) > 0.8 && y < 0.12 && z > -0.6)) continue; if (hat) { const o = pos[a + 1] - hat.y - hat.tilt * pos[a + 2]; if (hat.band ? Math.abs(o) < 0.1 : o > -0.07) continue; } const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; sum += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); cand.push(a, b, c); area.push(sum); }
  const root = () => { const r = rng() * sum; let lo = 0, hi = area.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; area[m] < r ? (lo = m + 1) : (hi = m); } let u = rng(), v = rng(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const k = [1 - u - v, u, v], P = [0, 0, 0], N = [0, 0, 0], R = [0, 0, 0]; for (let i = 0; i < 3; i++) { const o = cand[lo * 3 + i]; for (let c = 0; c < 3; c++) { P[c] += pos[o + c] * k[i]; N[c] += nor[o + c] * k[i]; R[c] += rest[o + c] * k[i]; } } return { P, N, R }; };
  const seg = style === 'curly' ? 14 : 5, out = [], norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); };
  // clumps: neighbouring strands lean towards a common tip
  const clumps = Array.from({ length: style === 'spiky' ? 210 : style === 'curly' ? 520 : 520 }, () => { const c = root(); c.j = [rng() - 0.5, rng() - 0.5, rng() - 0.5]; c.L = 0.75 + rng() * 0.55; c.ph = rng() * 6.28; c.dir = rng() < 0.5 ? -1 : 1; return c; });
  const count = { spiky: 15000, short: 14000, boxer: 17000, curly: 9500 }[style] * (hat && !hat.band ? 0.35 : 1);
  for (let i = 0; i < count; i++) {
    const { P, N, R } = root(); let best = clumps[0], bd = 9; for (const c of clumps) { const e = (c.P[0] - P[0]) ** 2 + (c.P[1] - P[1]) ** 2 + (c.P[2] - P[2]) ** 2; if (e < bd) { bd = e; best = c; } }
    const top = clamp((P[1] - 0.55) / 0.6), front = clamp((P[2] + 0.1) / 0.8), edge = clamp(above(...R) / 0.22, 0.25, 1); const pts = [], tone = clamp(0.5 + best.j[0] * 0.5 + (rng() - 0.5) * 0.55), jit = [rng() - 0.5, rng() - 0.5, rng() - 0.5];
    if (style === 'spiky') {
      const L = lerp(0.055, 0.44, smooth(0.12, 0.62, top)) * best.L * (0.55 + 0.45 * edge) * (0.82 + rng() * 0.25), D = norm([N[0] * 0.75 + best.j[0] * 0.55, N[1] * 0.7 + 1.0 * top - 0.9 * (1 - top), N[2] * 0.45 + 0.42 * front * top + best.j[2] * 0.4]), tip = [best.P[0] + D[0] * L, best.P[1] + D[1] * L, best.P[2] + D[2] * L], pull = lerp(0.12, 0.9, smooth(0.1, 0.6, top));
      for (let k = 0; k <= seg; k++) { const t = k / seg, e = Math.pow(t, 1.25) * pull; pts.push([0, 1, 2].map((c) => lerp(P[c] + D[c] * L * t + N[c] * 0.05 * t * (1 - t), lerp(P[c], tip[c], t), e) + jit[c] * 0.02 * t)); }
    } else if (style === 'boxer') {
      const L = lerp(0.012, 0.085, smooth(0.6, 1.0, R[1])) * (0.8 + rng() * 0.35), F = norm([N[0] + best.j[0] * 0.9 + jit[0] * 0.5, N[1] + best.j[1] * 0.4, N[2] + 0.25 * front + best.j[2] * 0.9 + jit[2] * 0.5]);
      for (let k = 0; k <= seg; k++) { const t = k / seg; pts.push([0, 1, 2].map((c) => P[c] + F[c] * L * t + jit[(c + 1) % 3] * L * 0.9 * t * t)); }
    } else if (style === 'short') {
      const L = (hat && !hat.band ? 1.25 : 1) * lerp(0.07, 0.24, top) * (0.7 + rng() * 0.5) * (0.6 + 0.4 * edge), part = P[0] > -0.28 ? 1 : -1, C = norm([part * 0.75 * top + N[0] * 0.2, -0.75 * (1 - top) + 0.12 * front, -0.35 + 0.55 * front * top]), dot = C[0] * N[0] + C[1] * N[1] + C[2] * N[2];
      const F = norm(C.map((v, c) => v - N[c] * dot + best.j[c] * 0.45 + jit[c] * 0.25)); for (let k = 0; k <= seg; k++) { const t = k / seg; pts.push([0, 1, 2].map((c) => P[c] + F[c] * L * t + N[c] * L * (0.55 * t - 0.33 * t * t) * (0.6 + 0.6 * top * front) + (best.P[c] - P[c]) * t * t * 0.25)); }
    } else {
      const L = lerp(0.16, 0.34, top) * (0.75 + rng() * 0.4) * (0.6 + 0.4 * edge), up = Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], a = norm([N[1] * up[2] - N[2] * up[1], N[2] * up[0] - N[0] * up[2], N[0] * up[1] - N[1] * up[0]]), b = [N[1] * a[2] - N[2] * a[1], N[2] * a[0] - N[0] * a[2], N[0] * a[1] - N[1] * a[0]];
      for (let k = 0; k <= seg; k++) { const t = k / seg, w = best.ph + best.dir * t * 10 + jit[0] * 0.5, r = 0.046 * Math.min(1, t * 3) * (0.8 + best.j[1] * 0.5); pts.push([0, 1, 2].map((c) => P[c] + (best.P[c] - P[c]) * 0.86 * Math.min(1, t * 1.8) + N[c] * L * Math.pow(t, 0.8) + (a[c] * Math.cos(w) + b[c] * Math.sin(w)) * r + best.j[c] * 0.12 * t + (c === 1 ? -0.09 * t * t : 0))); }
    }
    out.push({ p: pts, n: N, w: style === 'curly' ? 0.003 : style === 'spiky' ? 0.0034 : 0.003, r: tone });
  }
  const m = new T.Mesh(ribbons(out, seg), hairMaterial(color, 0.55)); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
  // every third strand is enough for the shadow, and small screens need fewer strands
  const n = out.length * seg * 6, part = (f) => Math.floor((out.length * f)) * seg * 6, full = Math.min(innerWidth, innerHeight) < 500 ? part(0.72) : n; m.geometry.setDrawRange(0, full);
  m.onBeforeShadow = () => m.geometry.setDrawRange(0, part(0.3)); m.onAfterShadow = () => m.geometry.setDrawRange(0, full); return m;
}
