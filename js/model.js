// Loads the scan based head, refines it (one Catmull-Clark step) and prepares a
// height field for hit tests. Runs in a worker; see face-worker.js.
export const MORPHS = ['blink', 'squint', 'wide', 'browDown', 'browUp', 'smile', 'frown', 'open', 'sneer', 'stretch', 'upper', 'lookUp', 'lookDown', 'puff'];
export const GRID = { x0: -1.15, y0: -1.5, w: 232, h: 280, d: 0.01 };
let base;

async function bin(u) { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.arrayBuffer(); }

/** Catmull-Clark topology for a quad mesh (triangles are stored as a,b,c,c). */
function subdivision(quads, V) {
  const nF = quads.length / 4, edges = new Map(), E = [], ef = [];
  const deg = new Uint8Array(V), fs = Array.from({ length: V }, () => []), es = Array.from({ length: V }, () => []), fe = new Int32Array(nF * 4).fill(-1);
  for (let f = 0; f < nF; f++) for (let k = 0; k < 4; k++) {
    const a = quads[f * 4 + k], b = quads[f * 4 + ((k + 1) % 4)]; if (a === b) continue; fs[a].push(f); deg[a]++;
    const key = a < b ? a * 65536 + b : b * 65536 + a; let e = edges.get(key); if (e === undefined) { e = E.length / 2; edges.set(key, e); E.push(a, b); ef.push(f, -1); es[a].push(e); es[b].push(e); } else ef[e * 2 + 1] = f; fe[f * 4 + k] = e;
  }
  const nE = E.length / 2, tri = [];
  for (let f = 0; f < nF; f++) for (let k = 0; k < 4; k++) { const a = quads[f * 4 + k], e = fe[f * 4 + k]; if (e < 0) continue; let j = (k + 3) % 4; if (fe[f * 4 + j] < 0) j = (k + 2) % 4; const p = V + e, q = V + nE + f, r = V + fe[f * 4 + j]; tri.push(a, p, q, a, q, r); }
  const N = V + nE + nF;
  function apply(src, c, smooth = true) {
    const o = new Float32Array(N * c), F0 = (V + nE) * c;
    for (let f = 0; f < nF; f++) { const t = quads[f * 4 + 2] === quads[f * 4 + 3] ? 3 : 4; for (let i = 0; i < c; i++) { let s = 0; for (let k = 0; k < t; k++) s += src[quads[f * 4 + k] * c + i]; o[F0 + f * c + i] = s / t; } }
    for (let e = 0; e < nE; e++) { const a = E[e * 2], b = E[e * 2 + 1], g = ef[e * 2 + 1]; for (let i = 0; i < c; i++) { let m = (src[a * c + i] + src[b * c + i]) / 2; if (smooth && g >= 0) m = (m * 2 + o[F0 + ef[e * 2] * c + i] + o[F0 + g * c + i]) / 4; o[(V + e) * c + i] = m; } }
    for (let v = 0; v < V; v++) { const L = es[v], n = L.length; for (let i = 0; i < c; i++) {
      const p = src[v * c + i]; if (!smooth || !n) { o[v * c + i] = p; continue; }
      let r = 0, bd = 0, bn = 0; for (const e of L) { const q = src[(E[e * 2] === v ? E[e * 2 + 1] : E[e * 2]) * c + i]; r += q; if (ef[e * 2 + 1] < 0) { bd += q; bn++; } }
      if (bn) { o[v * c + i] = bn === 2 ? (p * 6 + bd) / 8 : p; continue; }
      let f = 0; for (const g of fs[v]) f += o[F0 + g * c + i]; o[v * c + i] = (f / n + (r / n + p) + (n - 3) * p) / n; } }
    return o;
  }
  return { N, tri: new Uint32Array(tri), apply };
}
export function vertexNormals(p, tri) {
  const n = new Float32Array(p.length); for (let i = 0; i < tri.length; i += 3) { const a = tri[i] * 3, b = tri[i + 1] * 3, c = tri[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; } }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } return n;
}
async function loadBase(dir) {
  const [meta, B] = await Promise.all([fetch(dir + 'base.json').then((r) => r.json()), bin(dir + 'base.bin')]); const get = (T, [o, n]) => new T(B, o, n), pos = (a) => Float32Array.from(a, (v) => v / 12000);
  const S = meta.skin, sub = subdivision(get(Uint16Array, meta.parts.skin), S), rest = pos(get(Int16Array, meta.rest)), uv0 = get(Uint16Array, meta.uv), info0 = get(Uint8Array, meta.info);
  const uv = sub.apply(Float32Array.from(uv0.subarray(0, S * 2), (v) => v / 65535), 2, false), info = sub.apply(Float32Array.from(info0, (v) => v / 255), 3, false);
  const restS = sub.apply(rest.subarray(0, S * 3), 3), rn = vertexNormals(restS, sub.tri);
  const raw = {}, mp = [], mn = [];
  for (const k of MORPHS) { const [i, d] = meta.morphs[k], ix = get(Uint16Array, i), dv = get(Int16Array, d), full = new Float32Array(meta.n * 3); ix.forEach((v, j) => { for (let c = 0; c < 3; c++) full[v * 3 + c] = dv[j * 3 + c] / 32000; }); raw[k] = full; const dp = sub.apply(full.subarray(0, S * 3), 3), moved = restS.map((v, j) => v + dp[j]), nn = vertexNormals(moved, sub.tri); for (let j = 0; j < nn.length; j++) nn[j] -= rn[j]; mp.push(dp); mn.push(nn); }
  const parts = {}; for (const k of ['mouth', 'teeth', 'lac', 'lash']) { const q = get(Uint16Array, meta.parts[k]), m = new Map(), ids = [], idx = []; const id = (v) => { let r = m.get(v); if (r === undefined) { r = ids.length; m.set(v, r); ids.push(v); } return r; }; for (let i = 0; i < q.length; i += 4) { const [a, b, c, d] = [q[i], q[i + 1], q[i + 2], q[i + 3]].map(id); idx.push(a, b, c); if (c !== d) idx.push(a, c, d); }
    const uvs = new Float32Array(ids.length * 2); ids.forEach((v, i) => { uvs[i * 2] = uv0[v * 2] / 65535; uvs[i * 2 + 1] = uv0[v * 2 + 1] / 65535; });
    parts[k] = { ids, idx: new Uint16Array(idx), uv: uvs, morphs: MORPHS.map((n) => { const o = new Float32Array(ids.length * 3); ids.forEach((v, i) => { for (let c = 0; c < 3; c++) o[i * 3 + c] = raw[n][v * 3 + c]; }); return o; }) }; }
  // eyebrow strands hang on triangles of the coarse mesh
  const bt = get(Uint16Array, meta.brow[0]), bb = get(Float32Array, meta.brow[1]), bo = get(Float32Array, meta.brow[2]);
  const brow = { n: bt.length / 3, tri: bt, bary: bb, off: bo, morphs: MORPHS.map((n) => { const o = new Float32Array(bt.length); for (let s = 0; s < bt.length / 3; s++) for (let c = 0; c < 3; c++) o[s * 3 + c] = bb[s * 3] * raw[n][bt[s * 3] * 3 + c] + bb[s * 3 + 1] * raw[n][bt[s * 3 + 1] * 3 + c] + bb[s * 3 + 2] * raw[n][bt[s * 3 + 2] * 3 + c]; return o; }) };
  return { meta, sub, uv, info, rest: restS, mp, mn, parts, brow, S };
}
/** Static data every patient shares. */
export async function shared(dir) { const b = await (base ||= loadBase(dir)); return { tri: b.sub.tri, uv: b.uv, info: b.info, rest: b.rest, mp: b.mp, mn: b.mn, parts: Object.fromEntries(Object.entries(b.parts).map(([k, p]) => [k, { idx: p.idx, uv: p.uv, morphs: p.morphs }])), brow: { n: b.brow.n, off: b.brow.off, morphs: b.brow.morphs }, eyes: b.meta.eyes }; }
export async function person(dir, id) {
  const b = await (base ||= loadBase(dir)), raw = Float32Array.from(new Int16Array(await bin(dir + id + '.bin')), (v) => v / 12000);
  const pos = b.sub.apply(raw.subarray(0, b.S * 3), 3), tri = b.sub.tri, nor = vertexNormals(pos, tri), parts = {};
  for (const [k, p] of Object.entries(b.parts)) { const o = new Float32Array(p.ids.length * 3); p.ids.forEach((v, i) => { for (let c = 0; c < 3; c++) o[i * 3 + c] = raw[v * 3 + c]; }); parts[k] = o; }
  const B = b.brow, brow = new Float32Array(B.n * 3); for (let s = 0; s < B.n; s++) for (let c = 0; c < 3; c++) brow[s * 3 + c] = B.bary[s * 3] * raw[B.tri[s * 3] * 3 + c] + B.bary[s * 3 + 1] * raw[B.tri[s * 3 + 1] * 3 + c] + B.bary[s * 3 + 2] * raw[B.tri[s * 3 + 2] * 3 + c];
  // height field: z, normal and nearest vertex as seen from the front
  const G = GRID, z = new Float32Array(G.w * G.h).fill(-9), gn = new Float32Array(G.w * G.h * 3), vi = new Int32Array(G.w * G.h).fill(-1);
  for (let t = 0; t < tri.length; t += 3) {
    const I = [tri[t], tri[t + 1], tri[t + 2]], x = I.map((i) => (pos[i * 3] - G.x0) / G.d), y = I.map((i) => (pos[i * 3 + 1] - G.y0) / G.d), D = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]); if (D <= 1e-9) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(...x))), x1 = Math.min(G.w - 1, Math.floor(Math.max(...x))), y0 = Math.max(0, Math.ceil(Math.min(...y))), y1 = Math.min(G.h - 1, Math.floor(Math.max(...y)));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const b1 = ((i - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (j - y[0])) / D, b2 = ((x[1] - x[0]) * (j - y[0]) - (i - x[0]) * (y[1] - y[0])) / D, b0 = 1 - b1 - b2; if (b0 < -1e-6 || b1 < -1e-6 || b2 < -1e-6) continue; const zz = b0 * pos[I[0] * 3 + 2] + b1 * pos[I[1] * 3 + 2] + b2 * pos[I[2] * 3 + 2], o = j * G.w + i; if (zz <= z[o]) continue; z[o] = zz; vi[o] = b0 > b1 ? (b0 > b2 ? I[0] : I[2]) : b1 > b2 ? I[1] : I[2]; for (let c = 0; c < 3; c++) gn[o * 3 + c] = b0 * nor[I[0] * 3 + c] + b1 * nor[I[1] * 3 + c] + b2 * nor[I[2] * 3 + c]; }
  }
  return { pos, nor, parts, brow, z, gn, vi };
}

/** Hit tests on the resting face, used by the main thread. */
export class Face {
  constructor(p, d) { this.p = p; this.d = d; }
  height(x, y) { const G = GRID, u = (x - G.x0) / G.d, v = (y - G.y0) / G.d, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= G.w - 1 || j >= G.h - 1) return -9; const z = this.d.z, o = j * G.w + i, a = u - i, b = v - j, q = [z[o], z[o + 1], z[o + G.w], z[o + G.w + 1]]; const m = Math.max(...q); if (Math.min(...q) < m - 0.4) return m; return (q[0] * (1 - a) + q[1] * a) * (1 - b) + (q[2] * (1 - a) + q[3] * a) * b; }
  cell(x, y) { const G = GRID, i = Math.max(0, Math.min(G.w - 1, Math.round((x - G.x0) / G.d))), j = Math.max(0, Math.min(G.h - 1, Math.round((y - G.y0) / G.d))); return j * G.w + i; }
  normal(x, y) { const o = this.cell(x, y) * 3, n = this.d.gn, l = Math.hypot(n[o], n[o + 1], n[o + 2]); return l > 0.1 ? [n[o] / l, n[o + 1] / l, n[o + 2] / l] : [0, 0, 1]; }
  vertex(x, y) { return this.d.vi[this.cell(x, y)]; }
  raycast(o, d) {
    if (d[2] > -0.05) return null; let t = (1.45 - o[2]) / d[2], pt = t; const st = 0.012; for (let i = 0; i < 150; i++, pt = t, t += st) { const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t; if (z < -0.3) return null; if (this.height(x, y) >= z) { let a = pt, b = t; for (let k = 0; k < 10; k++) { const m = (a + b) / 2; this.height(o[0] + d[0] * m, o[1] + d[1] * m) >= o[2] + d[2] * m ? (b = m) : (a = m); } return [o[0] + d[0] * b, o[1] + d[1] * b, o[2] + d[2] * b]; } } return null;
  }
}
