// Picks free places for blemishes from the precomputed list of a patient.
import SPOTS from './spots.js';
export function findSpot(id, rng, r, taken, noseBias = 1) {
  const all = (SPOTS[id] || Object.values(SPOTS)[0]).filter((s) => s[1] < 800 - s[0] * s[0] * 0.00025), // clear of the hair line
    nose = all.filter((s) => s[3]), rest = all.filter((s) => !s[3]), p = Math.min(0.9, 0.42 * noseBias);
  for (let i = 0; i < 160; i++) {
    const L = rng() < p * (i > 90 ? 0.5 : 1) ? nose : rest, s = L[(rng() * L.length) | 0], q = [s[0] / 1000, s[1] / 1000, s[2] / 1000], k = i > 110 ? 0.75 : 1;
    if (taken.every((o) => Math.hypot(o.pos[0] - q[0], o.pos[1] - q[1], o.pos[2] - q[2]) >= (o.r + r) * k)) return q;
  }
  return null;
}
