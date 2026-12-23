// The rules. No graphics, no network, no clock of its own: the host calls
// tick(dt) and claim(); everything that happens comes out as events.
import { makeRng, clamp } from './util.js';
import { findSpot } from './face.js';

export const TOOLS = ['hand', 'steam', 'pin', 'loop', 'twz', 'strip', 'vac', 'wipe', 'cream'];
/** r: size, pts: perfect, ok: decent, hp: squeezes, spot: how much it likes the nose, tools: what works once it is open. */
export const TYPES = {
  bh: { r: 0.0165, pts: 5, fever: 0.4, tools: ['loop', 'strip', 'vac', 'hand'], spot: 2.1 },      // blackhead
  pim: { r: 0.062, pts: 60, ok: 30, open: 15, fever: 3, tools: ['loop', 'hand'], spot: 0.6 }, // whitehead: prick, then squeeze, or just burst it with the fingers
  mil: { r: 0.034, pts: 30, fever: 1.5, tools: ['pin'], spot: 0.2 },                     // milium: one prick
  hair: { r: 0.05, pts: 80, fever: 3, tools: ['twz'], spot: 0 },                         // ingrown hair
  big: { r: 0.05, pts: 100, fever: 4, tools: ['twz', 'hand'], spot: 1 },                         // giant plug
  cyst: { r: 0.115, pts: 80, ok: 40, open: 40, kill: 250, hp: 4, fever: 4, tools: ['loop', 'vac', 'hand'], spot: 0.15 }, // lance, empty, pull out the sac
  gold: { r: 0.036, pts: 100, fever: 5, life: 6, tools: ['loop', 'vac', 'twz', 'pin', 'hand'], spot: 0.8 },
};
const closed = (b) => TYPES[b.type].open && !b.open;
/** The tool a blemish asks for right now. */
export const toolFor = (b) => (closed(b) ? 'pin' : b.open === 2 ? 'twz' : TYPES[b.type].tools[0]);
export const canTreat = (tool, b) => (closed(b) ? tool === 'pin' || (tool === 'hand' && b.type === 'pim') : b.open === 2 ? tool === 'twz' : TYPES[b.type].tools.includes(tool));
export const Q = { OUCH: -1, OK: 1, PERFECT: 2, OPEN: 3, BLEED: 4, WIPE: 5, CREAM: 6, STEAM: 7 };
export const STEAM_TIME = 25;          // seconds the pores stay open
export const STUN = 3.4;               // the patient cries, nothing goes
export const KO_TIME = 4.6;            // the big cry before the round is over
export const SWEET = [0.6, 0.92];      // the moment a pimple is empty
export const COMBO_TIME = 3.2;         // seconds until a combo runs out
export const FEVER_NEED = 40;
export const FEVER_TIME = 8;
export const MAX_BLEMISHES = 190;
export const MAX_PLAYERS = 6;
export const multOf = (combo) => 1 + Math.min(4, Math.floor(combo / 8));

/** Judges a squeeze: 0 = not empty yet (nothing is lost), 2 = just right, 1 = a bit long, 4 = far too long, it bleeds. */
export function judge(charge) { return charge < SWEET[0] ? 0 : charge <= SWEET[1] ? 2 : charge < 1 ? 1 : 4; }

export const MODES = {
  career: { dur: 90, clearTime: 6, clearPts: 150, care: true, ko: true },
  daily: { dur: 90, clearTime: 0, clearPts: 150, care: true, ko: true },
  duel: { dur: 90, clearTime: 0, clearPts: 0 },
  team: { dur: 60, clearTime: 18, clearPts: 200, swap: true },
  zen: { dur: Infinity, clearTime: 0, clearPts: 150, care: true, ko: true },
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
    this.bl = new Map(); this.mess = new Map(); this.nextId = 1; this.players = new Map(); this.over = false;
    this.patientIx = 0; this.goldIn = 9 + this.rng() * 6; this.pause = 0; this.careT = 0; this.careMax = 0; this.koT = 0;
  }
  get face() { return this.o.patients[this.patientIx % this.o.patients.length]; }

  addPlayer(id) {
    if (!this.players.has(id)) this.players.set(id, { id, score: 0, combo: 0, best: 0, pops: 0, perfect: 0, ouch: 0, care: 0, fever: 0, feverLeft: 0, last: -99, pain: 0, stun: -9, steam: -9 });
    return this.players.get(id);
  }
  removePlayer(id) { this.players.delete(id); }

  start() { this.emit({ t: 'wave', wave: 0, face: this.face, bl: this.spawnWave() }); }

  waveSpec() {
    const w = this.wave, lv = this.o.level || 0, extra = Math.max(0, this.players.size - 1), more = this.o.more?.[this.face] || 1;
    return {
      cyst: w % 3 === 2 && lv >= 3 ? 2 : 1,
      big: Math.min(3, 1 + Math.floor((w + lv) / 4)),
      hair: Math.min(4, 1 + Math.floor((w * 2 + lv) / 4)),
      pim: Math.min(11, Math.round((3 + Math.floor(w * 0.7 + lv * 0.3)) * more ** 2) + extra),
      mil: Math.min(5, 2 + Math.floor((w + lv) / 3)),
      bh: Math.min(150, Math.round((84 + w * 8 + lv * 2) * (1 + (more - 1) / 2)) + extra * 10),
    };
  }
  spawnWave() {
    const s = this.waveSpec(), out = [];
    for (const type in s) for (let i = 0; i < s[type]; i++) this.spawn(type, out); // the big ones first, they need the space
    return out;
  }
  spawn(type, out) {
    if (this.bl.size >= MAX_BLEMISHES) return;
    const T = TYPES[type];
    const pos = findSpot(this.face, this.rng, T.r, [...this.bl.values()], T.spot);
    if (!pos) return;
    const b = { id: this.nextId++, type, pos, r: T.r, hp: T.hp || 1, open: 0, s: Math.floor(this.rng() * 1000), born: this.time };
    this.bl.set(b.id, b);
    out.push([b.id, type, pos[0], pos[1], pos[2], b.s, b.hp, b.open]);
  }

  hurt(pl, v) {
    pl.pain += this.time < pl.steam ? v / 2 : v; pl.ouch++;
    if (pl.pain >= 1 && this.cfg.ko) { pl.pain = 1; pl.combo = 0; this.koT = KO_TIME; this.emit({ t: 'ko', by: pl.id }); } // alone: the round is lost
    else if (pl.pain >= 1) { pl.pain = 0.4; pl.stun = this.time + STUN; pl.combo = 0; pl.score = Math.max(0, pl.score - 100); this.emit({ t: 'flinch', by: pl.id, score: pl.score }); }
    this.emit({ t: 'pain', by: pl.id, v: Math.round(pl.pain * 100) / 100 });
  }
  /** A player worked on blemish `id`; q is one of Q. */
  claim(pid, id, q) {
    const pl = this.players.get(pid);
    if (this.over || this.koT > 0 || !pl || this.time < pl.stun) return false;
    if (q === Q.OUCH) {
      pl.combo = 0; pl.score = Math.max(0, pl.score - 10);
      this.emit({ t: 'ouch', by: pid, id, score: pl.score }); this.hurt(pl, 0.2);
      return true;
    }
    if (q === Q.STEAM) { if (pl.steam > this.time + STEAM_TIME - 5) return false; pl.steam = this.time + STEAM_TIME; this.emit({ t: 'steam', by: pid }); return true; }
    if (q === Q.WIPE || q === Q.CREAM) return this.care(pl, id, q);
    const b = this.bl.get(id); if (!b) return false;
    const T = TYPES[b.type], shut = closed(b);
    if (q === Q.OPEN ? !shut : q === Q.BLEED ? !T.ok || (shut && b.type === 'cyst') : (q !== Q.OK && q !== Q.PERFECT) || (shut && !(q === Q.OK && b.type === 'pim'))) return false;
    if (b.open === 2 && q !== Q.PERFECT) return false;
    if (this.time - pl.last > COMBO_TIME) pl.combo = 0;
    pl.last = this.time; if (q !== Q.BLEED) pl.combo++; pl.best = Math.max(pl.best, pl.combo);
    if (q === Q.PERFECT && T.ok) pl.perfect++;
    let pts = q === Q.OPEN ? T.open : q === Q.BLEED ? 15 : q === Q.OK && T.ok ? T.ok : T.pts, dead = q !== Q.OPEN;
    if (q === Q.OPEN) b.open = 1;
    else if (b.open === 2) pts = T.kill;
    else if (b.type === 'cyst') { b.hp -= q === Q.PERFECT ? 2 : 1; dead = false; if (b.hp <= 0) { b.open = 2; b.hp = 1; } } // empty, but the sac is still in there
    const m = multOf(pl.combo) * (pl.feverLeft > 0 ? 2 : 1);
    pts *= m; pl.score += pts;
    if (dead) { this.bl.delete(id); pl.pops++; if (b.type !== 'gold') this.mess.set(id, 1); }
    this.emit({ t: 'pop', id, by: pid, q, pts, m, combo: pl.combo, score: pl.score, hp: dead ? 0 : b.hp, o: b.open });
    if (pl.feverLeft <= 0) {
      pl.fever += T.fever * (q === Q.PERFECT ? 1 : 0.5);
      if (pl.fever >= FEVER_NEED) { pl.fever = 0; pl.feverLeft = FEVER_TIME; this.emit({ t: 'fever', by: pid, on: 1 }); }
    }
    if (q === Q.BLEED) this.hurt(pl, 0.14); else if (q === Q.PERFECT && T.ok) pl.pain = Math.max(0, pl.pain - 0.03); // good work calms
    if (dead && !this.koT) this.checkClear(pid);
    return true;
  }
  /** Aftercare: wipe a treated spot, then soothe it. Keeps a running combo alive. */
  care(pl, id, q) {
    const want = q === Q.WIPE ? 1 : 2; if (this.mess.get(id) !== want) return false;
    const pts = q === Q.WIPE ? 5 : 15; if (q === Q.WIPE) this.mess.set(id, 2); else { this.mess.delete(id); pl.care++; pl.pain = Math.max(0, pl.pain - 0.06); }
    if (pl.combo && this.time - pl.last <= COMBO_TIME) pl.last = this.time; pl.score += pts;
    this.emit({ t: 'care', id, by: pl.id, q, pts, score: pl.score });
    if (this.careT > 0) { this.careT = Math.max(this.careT, 2.2); this.careBy = pl.id; if (!this.mess.size) this.finishFace(pl.id); }
    return true;
  }
  checkClear(pid) {
    if (this.careT > 0) return; for (const b of this.bl.values()) if (b.type !== 'gold') return;
    // everything is out: the clock stops for a moment of aftercare
    if (this.cfg.care && this.mess.size) { this.careT = 4; this.careMax = 12; this.careBy = pid; this.emit({ t: 'aftercare', n: this.mess.size }); return; }
    this.finishFace(pid);
  }
  finishFace(pid) {
    this.careT = 0; this.wave++; this.cleared++;
    const c = this.cfg;
    // every cleaned face buys a little less time than the one before
    const time = c.clearTime ? Math.max(3, c.clearTime - (c.swap ? (this.cleared - 1) * 0.8 : 0)) : 0;
    this.left += time;
    if (c.clearPts) for (const p of this.players.values()) p.score += c.clearPts;
    for (const id of [...this.bl.keys()]) this.bl.delete(id);
    this.mess.clear(); if (c.swap) this.patientIx++;
    this.pause = c.swap ? 2.2 : 1.1; // the clock is stopped while the next wave comes in
    this.emit({ t: 'clear', by: pid, n: this.cleared, time, pts: c.clearPts, next: this.face, scores: this.scores() });
  }
  scores() { return [...this.players.values()].map((p) => [p.id, p.score, p.combo, Math.round((p.feverLeft > 0 ? 1 : p.fever / FEVER_NEED) * 100) / 100, Math.round(p.pain * 100) / 100]); }

  tick(dt) {
    if (this.over) return;
    if (this.koT > 0) { this.koT -= dt; if (this.koT <= 0) this.finish(true); return; }
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) this.emit({ t: 'wave', wave: this.wave, face: this.face, bl: this.spawnWave() });
      return;
    }
    if (this.careT > 0) { this.time += dt; this.careT -= dt; this.careMax -= dt; for (const p of this.players.values()) if (p.combo) p.last = this.time; if (this.careT <= 0 || this.careMax <= 0) this.finishFace(this.careBy); return; }
    this.time += dt; this.left -= dt;
    for (const p of this.players.values()) {
      p.pain = Math.max(0, p.pain - dt * 0.014);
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
  finish(ko = false) {
    if (this.over) return;
    this.over = true; this.left = 0;
    this.emit({ t: 'end', ko, cleared: this.cleared, players: [...this.players.values()].map((p) => ({ id: p.id, score: p.score, best: p.best, pops: p.pops, perfect: p.perfect, ouch: p.ouch, care: p.care })).sort((a, b) => b.score - a.score) });
  }
  snapshot() {
    return { mode: this.o.mode, left: Number.isFinite(this.left) ? this.left : -1, wave: this.wave, cleared: this.cleared, face: this.face, paused: this.pause > 0 || this.careT > 0,
      bl: [...this.bl.values()].map((b) => [b.id, b.type, ...b.pos, b.s, b.hp, b.open]), scores: this.scores() };
  }
}

/** A computer player. It uses claim() like everybody else and can be beaten. */
export class Bot {
  constructor(id, match, skill, rng) { Object.assign(this, { id, match, skill, rng }); this.pos = [0, 0, 1.2]; this.tool = 'loop'; this.aim = null; this.t = 0.6 + rng(); this.down = false; this.job = null; }
  tick(dt) {
    const m = this.match;
    if (m.over || m.pause > 0) { this.down = false; this.job = null; this.t = 0.5 + this.rng(); return; }
    this.t -= dt;
    if (this.job && !m.bl.has(this.job.id)) { this.job = null; this.down = false; this.t = 0.25 + this.rng() * 0.4; }
    if (this.aim) for (let i = 0; i < 3; i++) this.pos[i] += (this.aim[i] - this.pos[i]) * clamp(dt * 9);
    if (this.t > 0) return;
    if (!this.job) {
      const all = [...m.bl.values()]; if (!all.length) return;
      this.job = all[Math.floor(this.rng() * all.length)]; this.aim = this.job.pos; this.tool = toolFor(this.job); this.down = false;
      this.t = 0.3 + (1 - this.skill) * 0.75 * (0.5 + this.rng());
    } else if (!this.down) {
      this.down = true;
      this.t = closed(this.job) ? 0.4 : { bh: 0.55, gold: 0.7, mil: 0.45, hair: 1, big: 1.2 }[this.job.type] || 1.05;
    } else {
      const b = this.job, r = this.rng();
      const q = closed(b) ? Q.OPEN : !TYPES[b.type].ok || b.open === 2 ? Q.PERFECT : r < 0.12 * (1.4 - this.skill) ? Q.BLEED : r < 0.35 + this.skill * 0.45 ? Q.PERFECT : Q.OK;
      m.claim(this.id, b.id, q);
      if (b.type === 'bh') { // squeezing takes the neighbours along
        for (const o of [...m.bl.values()]) if (o.type === 'bh' && o !== b && Math.hypot(o.pos[0] - b.pos[0], o.pos[1] - b.pos[1], o.pos[2] - b.pos[2]) < 0.075 && this.rng() < this.skill) m.claim(this.id, o.id, Q.PERFECT);
      }
      const again = q === Q.OPEN || m.bl.has(b.id); if (!again) this.job = null; else this.tool = toolFor(b); this.down = false; this.t = 0.12 + this.rng() * 0.35 * (1.5 - this.skill);
    }
  }
}
