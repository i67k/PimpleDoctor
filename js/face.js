// The face is a signed distance field. The same function drives the mesh, the
// pointer hit-test and blemish placement, so all three always agree.
import { clamp, smooth } from './util.js';

const hyp = Math.hypot;
function ell(x, y, z, rx, ry, rz) {
  const k0 = hyp(x / rx, y / ry, z / rz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  return (k0 * (k0 - 1)) / hyp(x / (rx * rx), y / (ry * ry), z / (rz * rz));
}
function cap(x, y, z, ax, ay, az, bx, by, bz, ra, rb) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const h = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz));
  return hyp(x - ax - dx * h, y - ay - dy * h, z - az - dz * h) - (ra + (rb - ra) * h);
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);

export const CENTER = [0, -0.08, 0.05];

export function makeFace(p) {
  const tipR = 0.235 * p.tip, tipY = -0.17 - p.noseDrop, tipZ = 0.93 + 0.2 * p.noseLen;
  const alaX = 0.19 * p.noseW * (0.7 + 0.3 * p.tip), alaR = 0.135 * p.ala;
  const eye = { x: 0.33 * p.eyeGap, y: 0.2, z: 0.715, r: 0.2 * p.eyeR };
  const mouthY = -0.6 - p.noseDrop * 0.5;

  function sdf(x, y, z) {
    const ax = Math.abs(x);
    let d = ell(x, y - 0.2, z + 0.08, 0.86, 0.98, 0.95);
    d = smin(d, ell(x, y + 0.5, z - 0.1, 0.62 * p.jaw, 0.55, 0.64), 0.28);
    d = smin(d, ell(x, y + 0.86, z - 0.48, 0.24 * p.chin, 0.17 * p.chin, 0.24), 0.26);
    d = smin(d, hyp(ax - 0.45, y + 0.26, z - 0.5) - 0.3 * p.cheek, 0.22);
    d = smin(d, cap(ax, y, z, 0.1, 0.42, 0.79, 0.46, 0.4, 0.63, 0.1 * p.browR, 0.09 * p.browR), 0.18);
    // muzzle around the mouth
    d = smin(d, ell(x, y - mouthY, z - 0.56, 0.32, 0.2, 0.26), 0.16);
    // eye sockets
    d = smax(d, -(hyp(ax - eye.x, y - eye.y, z - eye.z - 0.1) - eye.r * 0.98), 0.1);
    // nose: bridge, tip, wings
    d = smin(d, cap(x, y, z, 0, 0.32, 0.8, 0, tipY + 0.05, tipZ - 0.03, 0.085 * p.noseW, 0.165 * p.noseW), 0.13);
    d = smin(d, ell(x, y - tipY, z - tipZ, tipR * (0.6 + 0.4 * p.noseW), tipR * 0.95, tipR), 0.12);
    d = smin(d, ell(ax - alaX, y - tipY + 0.05, z - tipZ + 0.15, alaR, alaR * 0.92, alaR * 1.15), 0.06);
    // nostrils
    d = smax(d, -ell(ax - alaX * 0.56, y - tipY + tipR * 0.98, z - tipZ + 0.05, 0.062 * p.noseW, 0.075, 0.09), 0.05);
    return d;
  }
  function normal(x, y, z, out = [0, 0, 0]) {
    const e = 0.004;
    const a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), d = sdf(x + e, y + e, z + e);
    const nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d, l = hyp(nx, ny, nz) || 1;
    out[0] = nx / l; out[1] = ny / l; out[2] = nz / l;
    return out;
  }
  /** March from outside towards CENTER; returns the distance from CENTER. */
  function reach(dx, dy, dz, from = 2.2, steps = 48) {
    let t = from;
    for (let i = 0; i < steps; i++) {
      const d = sdf(CENTER[0] + dx * t, CENTER[1] + dy * t, CENTER[2] + dz * t);
      t -= d * 0.85;
      if (Math.abs(d) < 4e-4) break;
    }
    return Math.max(t, 0.1);
  }
  function surface(dx, dy, dz) {
    const l = hyp(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    const t = reach(dx, dy, dz);
    return [CENTER[0] + dx * t, CENTER[1] + dy * t, CENTER[2] + dz * t];
  }
  /** Ray in head space. Returns the hit point or null. */
  function raycast(o, d) {
    let t = Math.max(0, hyp(o[0], o[1], o[2]) - 2.2);
    for (let i = 0; i < 90; i++) {
      const h = sdf(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
      if (h < 0.0015) return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
      t += h * 0.85;
      if (t > 14) return null;
    }
    return null;
  }
  const face = { p, sdf, normal, reach, surface, raycast, eye, mouthY, tip: [0, tipY, tipZ], tipR, alaX };
  face.allowed = (q) => {
    const [x, y, z] = q, ax = Math.abs(x);
    if (z < 0.42 || y > 0.64 || y < -0.98) return false;
    if (hyp(ax - eye.x, (y - eye.y - 0.03) * 0.9) < eye.r * 1.42 && z < 1.0) return false;
    if (ax < 0.4 && Math.abs(y - mouthY) < 0.13 && z < tipZ) return false;
    if (hyp(ax - alaX * 0.56, y - tipY + tipR * 0.98) < 0.13 && y < tipY - tipR * 0.5) return false;
    if (y > 0.32 && y < 0.53 && ax > 0.08 && ax < 0.56) return false; // brows
    return true;
  };
  return face;
}

const ZONES = [
  // [centre x, centre y, spread x, spread y]
  { w: 5.2, x: 0, y: -0.12, sx: 0.27, sy: 0.24, nose: true },
  { w: 1, x: 0, y: 0.585, sx: 0.42, sy: 0.07 },
  { w: 1.5, x: -0.5, y: -0.24, sx: 0.2, sy: 0.24 },
  { w: 1.5, x: 0.5, y: -0.24, sx: 0.2, sy: 0.24 },
  { w: 0.8, x: 0, y: -0.86, sx: 0.24, sy: 0.08 },
];

/** Picks a free spot on the skin. `taken` holds {pos, r}. */
export function findSpot(face, rng, r, taken, noseBias = 1) {
  const N = [0, 0, 0];
  for (let tries = 0; tries < 140; tries++) {
    const relax = tries > 80 ? 0.72 : 1;
    let sum = 0;
    for (const z of ZONES) sum += z.nose ? z.w * noseBias : z.w;
    let k = rng() * sum, zone = ZONES[0];
    for (const z of ZONES) { k -= z.nose ? z.w * noseBias : z.w; if (k <= 0) { zone = z; break; } }
    const x = zone.x + (rng() + rng() - 1) * zone.sx, y = zone.y + (rng() + rng() - 1) * zone.sy;
    const q = face.raycast([x, y, 4], [0, 0, -1]);
    if (!q || !face.allowed(q)) continue;
    face.normal(q[0], q[1], q[2], N);
    if (N[2] < 0.3 || N[1] < -0.62) continue;
    let ok = true;
    for (const o of taken) if (hyp(o.pos[0] - q[0], o.pos[1] - q[1], o.pos[2] - q[2]) < (o.r + r) * relax) { ok = false; break; }
    if (ok) return q.map((v) => Math.round(v * 1000) / 1000);
  }
  return null;
}

/** Vertex data for the head mesh: a polar grid whose pole sits on the nose tip. */
export function buildHeadArrays(face, rings, segs) {
  const n = rings * (segs + 1);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), info = new Float32Array(n * 4);
  const idx = new Uint32Array((rings - 1) * segs * 6);
  let px = face.tip[0] - CENTER[0], py = face.tip[1] - CENTER[1], pz = face.tip[2] - CENTER[2];
  const pl = hyp(px, py, pz); px /= pl; py /= pl; pz /= pl;
  const N = [0, 0, 0], prev = new Float32Array(segs + 1).fill(2.2);
  let o = 0;
  for (let i = 0; i < rings; i++) {
    const th = Math.PI * Math.pow(i / (rings - 1), 1.55) * 0.93, st = Math.sin(th), ct = Math.cos(th);
    for (let j = 0; j <= segs; j++, o++) {
      const ph = (j / segs) * Math.PI * 2, u = Math.cos(ph) * st, v = Math.sin(ph) * st;
      // basis around the pole: right = +x, up = pole x right
      const dx = u + px * ct, dy = v * pz + py * ct, dz = -v * py + pz * ct;
      const t = face.reach(dx, dy, dz, i ? Math.min(prev[j] + 0.12, 2.2) : 2.2, 40);
      prev[j] = t;
      const x = CENTER[0] + dx * t, y = CENTER[1] + dy * t, z = CENTER[2] + dz * t;
      face.normal(x, y, z, N);
      pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z;
      nor[o * 3] = N[0]; nor[o * 3 + 1] = N[1]; nor[o * 3 + 2] = N[2];
      // ambient occlusion from the distance field
      let ao = 0;
      for (const h of [0.04, 0.11, 0.24]) ao += Math.max(0, h - face.sdf(x + N[0] * h, y + N[1] * h, z + N[2] * h)) / h;
      info[o * 4] = clamp(1 - ao * 0.42, 0.12, 1);
      // how thin the flesh is here -> light bleeds through
      const inner = -face.sdf(x - N[0] * 0.22, y - N[1] * 0.22, z - N[2] * 0.22);
      info[o * 4 + 1] = clamp(1 - inner / 0.2);
      const noseD = hyp(x, y - face.tip[1], z - face.tip[2]);
      const cheekD = hyp(Math.abs(x) - 0.5, y + 0.25, z - 0.72);
      info[o * 4 + 2] = clamp(smooth(0.5, 0.1, noseD) + smooth(0.36, 0.05, cheekD) * 0.75);
      info[o * 4 + 3] = 1;
    }
  }
  let k = 0;
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < segs; j++) {
    const a = i * (segs + 1) + j, b = a + segs + 1;
    idx[k++] = a; idx[k++] = b; idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1; idx[k++] = a + 1;
  }
  return { pos, nor, info, idx };
}
