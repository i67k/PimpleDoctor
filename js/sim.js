// The rules. No graphics, no network, no clock of its own: the host calls
// tick(dt) and claim(); everything that happens comes out as events.
import { makeRng, clamp } from './util.js';
import { findSpot } from './face.js';

export const TYPES = {
  bh: { r: 0.031, pts: 10, fever: 1 },
  pim: { r: 0.066, pts: 60, ok: 25, fever: 3 },
  cyst: { r: 0.11, pts: 50, ok: 25, kill: 200, hp: 5, fever: 3 },
  gold: { r: 0.036, pts: 100, fever: 5, life: 5 },
};
export const SWEET = [0.68, 0.93];     // the green zone of a pimple
export const COMBO_TIME = 3.2;         // seconds until a combo runs out
export const FEVER_NEED = 34;
export const FEVER_TIME = 8;
export const MAX_BLEMISHES = 60;
export const MAX_PLAYERS = 6;
export const multOf = (combo) => 1 + Math.min(4, Math.floor(combo / 8));

/** Judges a released pimple: 2 = perfect, 1 = okay, 0 = too early, -1 = ouch. */
export function judge(charge) {
  if (charge > 1) return -1;
  if (charge >= SWEET[0] && charge <= SWEET[1]) return 2;
  return charge >= 0.42 ? 1 : 0;
}

export const MODES = {
  career: { dur: 60, clearTime: 4, clearPts: 150 },
  daily: { dur: 90, clearTime: 0, clearPts: 150 },
  duel: { dur: 75, clearTime: 0, clearPts: 0 },
  team: { dur: 45, clearTime: 14, clearPts: 200, swap: true },
  zen: { dur: Infinity, clearTime: 0, clearPts: 0 },
};

export class Match {
  /**
   * @param {object} o mode, seed, level (0..), patients: ordered ids, more: blemish factor by id
   * @param {(ev:object)=>void} emit
   */
  constructor(o, emit) {
    this.o = o; this.emit = emit; this.cfg = MODES[o.mode];
    this.rng = makeRng(o.seed);
    this.left = this.cfg.dur; this.time = 0; this.wave = 0; this.cleared = 0;
    this.bl = new Map(); this.nextId = 1; this.players = new Map(); this.over = false;
    this.patientIx = 0; this.goldIn = 9 + this.rng() * 6; this.pause = 0;
  }
  get face() { return this.o.patients[this.patientIx % this.o.patients.length]; }

  addPlayer(id) {
    if (!this.players.has(id)) this.players.set(id, { id, score: 0, combo: 0, best: 0, pops: 0, perfect: 0, ouch: 0, fever: 0, feverLeft: 0, last: -99 });
    return this.players.get(id);
  }
  removePlayer(id) { this.players.delete(id); }

  start() { this.emit({ t: 'wave', wave: 0, face: this.face, bl: this.spawnWave() }); }

  waveSpec() {
    const w = this.wave, lv = this.o.level || 0, extra = Math.max(0, this.players.size - 1), more = this.o.more?.[this.face] || 1;
    return {
      bh: Math.min(38, Math.round((17 + w * 2 + lv) * (1 + (more - 1) / 2)) + extra * 4),
      pim: Math.min(12, Math.round((3 + Math.floor(w * 0.8 + lv * 0.35)) * more ** 2) + extra),
      cyst: (w % 3 === 2 || (lv >= 4 && w % 2 === 1)) ? 1 : 0,
    };
  }
  spawnWave() {
    const s = this.waveSpec(), out = [];
    for (let i = 0; i < s.cyst; i++) this.spawn('cyst', out);
    for (let i = 0; i < s.pim; i++) this.spawn('pim', out);
    for (let i = 0; i < s.bh; i++) this.spawn('bh', out);
    return out;
  }
  spawn(type, out) {
    if (this.bl.size >= MAX_BLEMISHES) return;
    const T = TYPES[type];
    const pos = findSpot(this.face, this.rng, T.r, [...this.bl.values()], type === 'bh' ? 1.6 : type === 'cyst' ? 0.35 : 0.8);
    if (!pos) return;
    const b = { id: this.nextId++, type, pos, r: T.r, hp: T.hp || 1, s: Math.floor(this.rng() * 1000), born: this.time };
    this.bl.set(b.id, b);
    out.push([b.id, type, pos[0], pos[1], pos[2], b.s, b.hp]);
  }

  /** A player finished blemish `id` with quality q (see judge). */
  claim(pid, id, q) {
    const pl = this.players.get(pid);
    if (this.over || !pl) return false;
    if (q === -1) {
      pl.combo = 0; pl.ouch++;
      this.emit({ t: 'ouch', by: pid, id });
      return true;
    }
    const b = this.bl.get(id);
    if (!b || (q !== 1 && q !== 2)) return false;
    const T = TYPES[b.type];
    if (this.time - pl.last > COMBO_TIME) pl.combo = 0;
    pl.last = this.time; pl.combo++; pl.best = Math.max(pl.best, pl.combo);
    if (q === 2 && (b.type === 'pim' || b.type === 'cyst')) pl.perfect++;
    let pts = q === 1 && T.ok ? T.ok : T.pts, dead = true;
    if (b.type === 'cyst') { b.hp -= q; dead = b.hp <= 0; if (dead) pts += T.kill; }
    const m = multOf(pl.combo) * (pl.feverLeft > 0 ? 2 : 1);
    pts *= m; pl.score += pts;
    if (dead) { this.bl.delete(id); pl.pops++; }
    this.emit({ t: 'pop', id, by: pid, q, pts, m, combo: pl.combo, score: pl.score, hp: dead ? 0 : b.hp });
    if (pl.feverLeft <= 0) {
      pl.fever += T.fever * (q === 2 ? 1 : 0.5);
      if (pl.fever >= FEVER_NEED) { pl.fever = 0; pl.feverLeft = FEVER_TIME; this.emit({ t: 'fever', by: pid, on: 1 }); }
    }
    if (dead) this.checkClear(pid);
    return true;
  }
  checkClear(pid) {
    for (const b of this.bl.values()) if (b.type !== 'gold') return;
    this.wave++; this.cleared++;
    const c = this.cfg;
    // every cleaned face buys a little less time than the one before
    const time = c.clearTime ? Math.max(3, c.clearTime - (c.swap ? (this.cleared - 1) * 0.8 : 0)) : 0;
    this.left += time;
    if (c.clearPts) for (const p of this.players.values()) p.score += c.clearPts;
    for (const id of [...this.bl.keys()]) this.bl.delete(id);
    if (c.swap) this.patientIx++;
    this.pause = c.swap ? 2.2 : 1.1; // the clock is stopped while the next wave comes in
    this.emit({ t: 'clear', by: pid, n: this.cleared, time, pts: c.clearPts, next: this.face, scores: this.scores() });
  }
  scores() { return [...this.players.values()].map((p) => [p.id, p.score, p.combo, Math.round((p.feverLeft > 0 ? 1 : p.fever / FEVER_NEED) * 100) / 100]); }

  tick(dt) {
    if (this.over) return;
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) this.emit({ t: 'wave', wave: this.wave, face: this.face, bl: this.spawnWave() });
      return;
    }
    this.time += dt; this.left -= dt;
    for (const p of this.players.values()) {
      if (p.combo && this.time - p.last > COMBO_TIME) { p.combo = 0; this.emit({ t: 'combo', by: p.id }); }
      if (p.feverLeft > 0) { p.feverLeft -= dt; if (p.feverLeft <= 0) this.emit({ t: 'fever', by: p.id, on: 0 }); }
    }
    this.goldIn -= dt;
    if (this.goldIn <= 0) {
      this.goldIn = 8 + this.rng() * 9;
      const out = []; this.spawn('gold', out);
      if (out.length) this.emit({ t: 'spawn', bl: out });
    }
    for (const b of this.bl.values()) if (b.type === 'gold' && this.time - b.born > TYPES.gold.life) { this.bl.delete(b.id); this.emit({ t: 'gone', id: b.id }); }
    if (this.left <= 0) this.finish();
  }
  finish() {
    if (this.over) return;
    this.over = true; this.left = 0;
    this.emit({ t: 'end', cleared: this.cleared, players: [...this.players.values()].map((p) => ({ id: p.id, score: p.score, best: p.best, pops: p.pops, perfect: p.perfect, ouch: p.ouch })).sort((a, b) => b.score - a.score) });
  }
  snapshot() {
    return { mode: this.o.mode, left: Number.isFinite(this.left) ? this.left : -1, wave: this.wave, cleared: this.cleared, face: this.face, paused: this.pause > 0,
      bl: [...this.bl.values()].map((b) => [b.id, b.type, ...b.pos, b.s, b.hp]), scores: this.scores() };
  }
}

/** A computer player. It uses claim() like everybody else and can be beaten. */
export class Bot {
  constructor(id, match, skill, rng) { Object.assign(this, { id, match, skill, rng }); this.pos = [0, 0, 1.2]; this.aim = null; this.t = 0.6 + rng(); this.down = false; this.job = null; }
  tick(dt) {
    const m = this.match;
    if (m.over || m.pause > 0) { this.down = false; this.job = null; this.t = 0.5 + this.rng(); return; }
    this.t -= dt;
    if (this.job && !m.bl.has(this.job.id)) { this.job = null; this.down = false; this.t = 0.25 + this.rng() * 0.4; }
    if (this.aim) for (let i = 0; i < 3; i++) this.pos[i] += (this.aim[i] - this.pos[i]) * clamp(dt * 9);
    if (this.t > 0) return;
    if (!this.job) {
      const all = [...m.bl.values()]; if (!all.length) return;
      this.job = all[Math.floor(this.rng() * all.length)]; this.aim = this.job.pos; this.down = false;
      this.t = 0.3 + (1 - this.skill) * 0.75 * (0.5 + this.rng());
    } else if (!this.down) {
      this.down = true;
      this.t = this.job.type === 'bh' ? 0.85 : this.job.type === 'gold' ? 0.7 : 1.05;
    } else {
      const b = this.job, r = this.rng();
      const q = b.type === 'bh' || b.type === 'gold' ? 2 : r < 0.12 * (1.4 - this.skill) ? -1 : r < 0.35 + this.skill * 0.45 ? 2 : 1;
      m.claim(this.id, b.id, q);
      if (b.type === 'bh') { // squeezing takes the neighbours along
        for (const o of [...m.bl.values()]) if (o.type === 'bh' && o !== b && Math.hypot(o.pos[0] - b.pos[0], o.pos[1] - b.pos[1], o.pos[2] - b.pos[2]) < 0.1 && this.rng() < this.skill) m.claim(this.id, o.id, 2);
      }
      this.job = null; this.down = false; this.t = q === -1 ? 0.9 : 0.12 + this.rng() * 0.35 * (1.5 - this.skill);
    }
  }
}
