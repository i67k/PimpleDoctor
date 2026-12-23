// Progress lives in localStorage only; nothing leaves the device.
const KEY = 'pimpledoctor';
const fresh = { v: 1, name: '', color: 0, xp: 0, stars: {}, best: {}, free: {}, daily: {}, streak: 0, lastDay: '', sfx: true, music: true, vib: true, lang: '', assist: false, seen: {} };
let data;
try { data = { ...fresh, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { data = { ...fresh }; }
for (const k of ['stars', 'best']) for (const old of ['gesell', 'malte']) if (data[k]?.[old]) { data[k].carl ??= data[k][old]; delete data[k][old]; } // renamed patient
export const store = data;
export function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode: keep it in memory */ } }

export const GLOVES = [
  { c: '#18b8a6', lv: 1 }, { c: '#ff6b57', lv: 1 }, { c: '#ffc533', lv: 1 }, { c: '#4d8df6', lv: 1 },
  { c: '#ef7fc0', lv: 3 }, { c: '#8bd346', lv: 5 }, { c: '#f4f1ea', lv: 7 }, { c: '#8f5cf0', lv: 10 },
];
/** Level 1 at 0 XP; every level takes 60 XP more than the one before. */
export function level(xp) { let l = 1, need = 120; while (xp >= need) { xp -= need; l++; need += 60; } return { l, at: xp, need }; }
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const GOALS = [1200, 4000, 9000];
export const starsFor = (ix, score) => GOALS.filter((n) => score >= Math.round((n * (1 + ix * 0.07)) / 50) * 50).length;
export const starGoals = (ix) => GOALS.map((n) => Math.round((n * (1 + ix * 0.07)) / 50) * 50);
