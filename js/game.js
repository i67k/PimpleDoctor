// One round as the player sees it: instruments, juice, HUD hooks. Rules live in sim.js.
import * as T from '../vendor/three.min.js';
import { Tool, PRESS } from './tools.js';
import { Strip, DRY } from './strip.js';
import { patientById } from './patients.js';
import { TYPES, SWEET, TOOLS, Q, STEAM_TIME, STUN, KO_TIME, judge, toolFor, canTreat } from './sim.js';
import { MAX_PRESS } from './skin.js';
import { GLOVES } from './store.js';
import { clamp, damp, smooth } from './util.js';

const CREAM = ['#f3e2b2', '#ecd596', '#e2c47e', '#f8efd2'], BLOOD = ['#8c1410', '#a51a14', '#6d0d0b'], SPARK = ['#fff6c9', '#ffffff', '#ffd45c'];
const NONE = [0.05, 0, 0], V = (a) => new T.Vector3(a[0], a[1], a[2]), TMP = new T.Vector3();
const MATTER = { pim: 'pus', cyst: 'cyst', big: 'big', hair: 'hair', gold: 'gold', bh: 'bh' };
const closed = (b) => !!b.T.open && !b.open, unit = () => Math.min(innerWidth, innerHeight);
const why = (b) => 'w_' + (b.open === 2 ? 'sac' : b.type), pulls = (b) => b.type === 'hair' || b.type === 'big' || b.open === 2;
const PULL = { hair: 0.2, big: 0.24, cyst: 0.2 }, PEEL = 0.5; // how far to drag, in screen heights

export class Play {
  constructor(stage, sound, ui) { this.st = stage; this.snd = sound; this.ui = ui; this.bl = new Map(); this.scars = new Map(); this.hands = new Map(); this.queue = []; this.busy = false; this.ptr = { x: innerWidth / 2, y: innerHeight / 2, down: false, inside: false, touch: false, speed: 0 }; this.active = false; this.menu = true; this.tool = 'loop'; this.assist = false; this.ready = Promise.resolve(); }

  begin(o) { // o: mode, me, players, patients, menu, claim, cursor
    this.end(); this.o = o; this.active = true; this.menu = !!o.menu; this.players = new Map(o.players.map((p) => [p.id, p])); this.me = o.me; this.left = -1; this.stop = true; this.care = false; this.total = 0; this.live = false; this.combo = 0; this.lastSec = 99; this.st.cleanT = 0; this.queue.length = 0;
    this.steamP = 0; this.steamT = 0; this.stun = 0; this.fill = 0; this.suckT = 0; this.pain = 0; this.st.resetView(); this.prev = null; this.setTool('hand');
    this.gen = (this.gen || 0) + 1; this.switchTo(o.patients[0]);
    if (o.mode === 'team') this.st.prepare(patientById(o.patients[1]));
  }
  switchTo(id) { const g = this.gen; this.busy = true; return this.st.setPatient(patientById(id)).then(() => { if (g !== this.gen) return; this.snd.voice = patientById(id).voice; this.busy = false; this.flush(); }); }
  flush() { while (!this.busy && this.queue.length) this.handle(this.queue.shift()); }
  wipeFace() { for (const b of [...this.bl.values(), ...this.scars.values()]) this.free(b); this.bl.clear(); this.scars.clear(); this.target = this.grab = this.prick = null; }
  end() { this.active = false; this.release(true); this.wipeFace(); this.st.strip.reset(); this.st.cry.stop(); this.st.madT = 0; this.st.wetT = 0; for (const h of this.hands.values()) h.dispose(); this.hands.clear(); for (let i = 0; i < MAX_PRESS; i++) this.st.setPress(i, null, null, 0); this.st.feverOn = false; this.snd.heat = 0; this.quiet(); this.ui.ring(null); this.ui.need(null); }
  quiet() { this.snd.squish(0, 0); this.snd.motor(0); this.snd.steamOn(0); }
  setTool(k) { if (!TOOLS.includes(k)) return; if (k !== this.tool) { this.release(true); this.tool = k; } this.ui.tool(k); }

  // --- events from the referee ---------------------------------------------
  event(ev) { if (!this.active) return; if (this.busy) this.queue.push(ev); else this.handle(ev); }
  handle(ev) {
    const mine = ev.by === this.me, st = this.st;
    switch (ev.t) {
      case 'cd': if (!this.menu) { this.ui.count(ev.n); this.snd.count(ev.n); st.view.tzoom = ev.n > 1 ? 1.5 : st.home || 1; } if (ev.n === 0) this.live = true; break; // step back, then lean in
      case 'wave': if (st.char?.p.id !== ev.face) { this.queue.unshift(ev); this.switchTo(ev.face); return; } this.release(true); this.wipeFace(); if (st.strip.state === 'on') st.strip.reset(); this.total = ev.bl.length; ev.bl.forEach((a, i) => this.add(a, i * 0.0015)); this.stop = this.care = false; this.live = true; st.cleanT = 0; break;
      case 'spawn': ev.bl.forEach((a) => this.add(a, 0)); this.ui.hint('gold'); break;
      case 'snap': this.left = ev.left; this.ui.scores(ev.scores); if (ev.live) { this.live = true; this.queue.unshift({ t: 'wave', face: ev.face, bl: ev.bl }); this.flush(); } break;
      case 'sync': this.left = ev.left; this.stop = ev.stop && !this.care; this.ui.scores(ev.scores); break;
      case 'pop': this.onPop(ev, mine); break;
      case 'care': this.onCare(ev, mine); break;
      case 'aftercare': this.care = true; this.prev = this.tool; this.release(true); if (st.strip.state === 'on') st.strip.reset(); if (!this.menu) this.ui.aftercare(); this.setTool('wipe'); break;
      case 'ouch': if (!mine) st.char?.mood('ouch', 0.5); else { this.combo = 0; this.ui.combo(0); this.ui.score(ev.score); } break;
      case 'pain': if (mine) { this.pain = ev.v; st.madT = this.menu ? 0 : ev.v; this.ui.pain(ev.v); } break;
      case 'ko': this.stop = true; this.release(true); this.sob(KO_TIME); st.shake = 1.6; this.combo = 0; this.ui.combo(0); st.resetView(); st.view.tzoom = (st.home || 1) * 0.94; this.snd.buzz([120, 60, 200]); this.ui.ko(); break;
      case 'flinch': this.sob(STUN); st.nudge.set((Math.random() - 0.5) * 0.2, -0.13); if (mine) { this.release(true); this.stun = STUN; this.combo = 0; this.ui.combo(0); this.ui.score(ev.score); if (!this.menu) this.ui.flinch(); st.shake = 1; this.snd.buzz([80, 50, 80]); } break;
      case 'steam': if (mine) { this.steamT = STEAM_TIME; st.wetT = 1; if (!this.menu) { this.snd.ready(); this.ui.steamed(); } } break;
      case 'combo': if (mine) { this.combo = 0; this.ui.combo(0); } break;
      case 'fever': if (mine) { st.feverOn = !!ev.on; this.snd.heat = ev.on ? 1 : 0; if (!this.menu) { this.snd.fever(ev.on); this.ui.fever(!!ev.on); } if (ev.on) { st.shake = 0.5; this.snd.buzz([30, 30, 60]); } } break;
      case 'gone': { const b = this.bl.get(ev.id); if (b) this.kill(b, false); break; }
      case 'clear': this.onClear(ev); break;
      case 'end': this.live = false; this.release(true); this.ui.end(ev); break;
    }
  }
  /** Tears, snot and wailing. */
  sob(secs) { const st = this.st; if (!st.char) return; st.char.mood('cry', secs + 0.4); st.cry.pop = () => { if (!this.menu) this.snd.splat(0.5); }; st.cry.start(st.face, st.char.eye[0].position.y, secs); if (st.strip.state === 'on') st.strip.reset(); if (!this.menu) this.snd.cry(secs); }
  onClear(ev) {
    const st = this.st; this.stop = true; this.care = false; this.release(true); this.wipeFace(); if (st.strip.state === 'on') st.strip.reset(); st.cleanT = 1; st.pulse = 1; st.wetT = this.steamT = 0; st.char.mood(Math.random() < 0.5 ? 'bliss' : 'happy', 1.6); this.setTool(this.prev || this.tool); this.prev = null;
    st.parts.sparkle(new T.Vector3(0, 0, 1.15), new T.Vector3(0, 0, 1), 34, 0.8, SPARK, 1.7); if (!this.menu) { this.snd.clear(); this.ui.clear(ev); st.resetView(); st.view.tzoom = st.home || 1; }
    if (this.o.mode === 'team') { const g = this.gen, i = this.o.patients.indexOf(ev.next), nx = this.o.patients[(i + 1) % this.o.patients.length]; st.prepare(patientById(ev.next)); setTimeout(() => { if (g === this.gen && this.active) { this.switchTo(ev.next).then(() => st.prepare(patientById(nx))); } }, 1050); }
  }
  add(a, delay) {
    const [id, type, x, y, z, s, hp, open] = a; if (!TYPES[type] || this.bl.has(id)) return; const st = this.st, pos = V([x, y, z]), n = V(st.face.normal(x, y));
    const b = { id, type, pos, n, s, hp, open: open || 0, gape: open ? 1 : 0, T: TYPES[type], ext: 0, charge: 0, sore: 0, born: -delay, claimed: false, p: pos.clone(), kick: 0, v: st.face.vertex(x, y), d: new T.Vector3() };
    b.R = type === 'bh' ? 0.0135 + (s % 13) * 0.00062 : b.T.r; this.dress(b, type); this.bl.set(id, b);
  }
  /** Gives a blemish or its remains a patch on the skin. */
  dress(b, kind) { if (b.pool) b.pool.release(b.slot); b.kind = kind; b.pool = b.type === 'bh' ? this.st.tiny : this.st.blem; b.slot = b.pool.take(this.st.face, b.pos, b.n, b.R); }
  free(b) { b.pool?.release(b.slot); b.pool = null; if (b.noodle && !b.noodle.fly && !b.noodle.suck) this.st.noodles.drop(b.noodle); b.noodle = null; }
  /** Takes a blemish out of play; what stays is a sore spot that wants to be cared for. */
  kill(b, blood) {
    this.bl.delete(b.id); if (b.noodle && !b.noodle.fly && !b.noodle.suck) this.st.noodles.drop(b.noodle); b.noodle = null; if (this.target === b) { this.target = null; this.ui.ring(null); } if (this.grab?.b === b) this.grab = null; if (this.prick?.b === b) this.prick = null;
    if (b.type === 'gold' || blood === false) return this.free(b); b.R *= b.type === 'bh' ? 1.05 : b.type === 'cyst' ? 0.62 : 0.8; b.age = 0; b.care = 1; b.blood = blood; b.charge = 0; this.dress(b, 'scar'); this.scars.set(b.id, b);
  }

  // --- what comes out ---------------------------------------------------------
  claim(b, q) { // small ones answer at once, without waiting for the host
    if (b.type === 'bh' && q === Q.PERFECT) { b.claimed = true; this.expel(b); this.combo++; this.snd.pop(this.combo, false); this.snd.buzz(8); if (Math.random() < 0.4) this.st.char.mood('wince', 0.2); }
    this.o.claim(b.id, q);
  }
  expel(b, power = 1, how = this.tool) {
    const st = this.st, kind = b.sac ? 'sac' : MATTER[b.type]; if (!kind || b.pasted) return; const it = b.noodle || st.noodles.add(b.p.toArray(), b.n, b.s, kind); b.noodle = null; if (!it) return;
    if (how === 'vac') { it.grow = Math.max(it.grow, 0.5); st.noodles.suck(it, this.mouth ||= new T.Vector3()); this.fill = Math.min(1, this.fill + (b.type === 'cyst' ? 0.09 : 0.012)); this.snd.slurp(); } else st.noodles.launch(it, power);
    if (b.type !== 'bh') st.parts.burst(b.p, b.n, 5, 0.5, b.type === 'gold' ? ['#ffc533'] : CREAM);
  }
  onPop(ev, mine) {
    const b = this.bl.get(ev.id), st = this.st, who = this.players.get(ev.by), col = GLOVES[who?.color ?? 0].c; if (!b) return; const at = b.p.clone().addScaledVector(b.n, 0.05), dead = ev.hp <= 0, bleed = ev.q === Q.BLEED, top = b.p.clone().addScaledVector(b.n, 0.02);
    if (ev.q === Q.OPEN) { // a bead of pus wells up
      b.open = 1; b.hp = ev.hp; b.charge = 0; b.kick = 0.35; if (mine) this.snd.prick(); st.parts.burst(top, b.n, b.type === 'cyst' ? 9 : 4, 0.4, b.type === 'cyst' ? [...CREAM, ...BLOOD] : CREAM); st.char.mood('wince', 0.25);
    } else if (b.T.ok) {
      const big = b.type === 'cyst'; b.sac = big && dead; const k = (ev.q === Q.PERFECT ? 1 : 0.7) * (big ? 1.4 : 1); if (dead || big) this.expel(b, 0.9 + k * 0.25, mine ? this.tool : 'loop'); b.kick = 1; b.hp = ev.hp; if (ev.o === 2 && b.open !== 2) { b.open = 2; b.charge = 0; if (this.target === b) this.target = null; if (mine) this.ui.say('w_sac', 'twz'); } st.parts.burst(top, b.n, Math.round(20 * k), 0.6 + k * 0.4, bleed ? [...BLOOD, ...BLOOD, ...CREAM] : big ? [...CREAM, BLOOD[0]] : CREAM);
      if (mine) { if (b.sac) this.snd.pluck(true); this.snd.splat(Math.min(1, 0.5 + k * 0.4)); this.snd.pop(ev.combo, true); st.shake = Math.max(st.shake, 0.3 * k); this.snd.buzz(ev.q === Q.PERFECT ? [12, 20, 28] : 16); if (ev.q === Q.PERFECT) { this.snd.perfect(ev.combo); st.pulse = Math.max(st.pulse, 0.4); } if (bleed) this.snd.ouch(); }
      st.char.mood(bleed ? 'ouch' : ev.q === Q.PERFECT ? (Math.random() < 0.4 ? 'bliss' : 'wow') : 'wince', 0.55);
    } else if (!b.claimed) {
      this.expel(b, 0.7, mine ? this.tool : 'loop'); st.char.mood('wince', 0.3); if (mine) { if (b.type === 'mil') { this.snd.prick(); this.snd.pop(ev.combo, false); st.parts.burst(top, b.n, 3, 0.7, ['#f7f1e2']); } else this.snd.pluck(b.type === 'big'); this.snd.buzz(18); if (b.type === 'big') { st.shake = 0.35; st.pulse = 0.4; } }
    }
    if (b.type === 'gold' && mine) { this.snd.gold(); st.parts.sparkle(b.p, b.n, 26, 1.2, ['#ffe27a', '#ffc533', '#fff']); st.pulse = 1; }
    if (mine) { this.combo = ev.combo; if (!this.menu) { this.ui.points(st.toScreen(at), ev, b.type); this.ui.combo(ev.combo, ev.m); this.ui.score(ev.score); } }
    else if (!this.menu) { this.ui.other(st.toScreen(at), ev.pts, col); if (b.claimed || (this.target === b && b.charge > 0.1 && dead)) this.ui.stolen(who?.name); }
    if (dead) { this.kill(b, bleed ? 1 : b.type === 'cyst' ? 0.7 : b.type === 'bh' ? 0 : 0.25); let n = 0; for (const q of this.bl.values()) if (q.type !== 'gold') n++; st.cleanT = this.total ? (1 - n / this.total) * 0.7 : 0; }
  }
  onCare(ev, mine) {
    const b = this.scars.get(ev.id), st = this.st; if (!b) return;
    if (ev.q === Q.WIPE) { b.care = 2; b.blood = 0; } else { b.care = 3; b.age = 0; b.R = Math.max(0.05, b.R * 1.1); this.dress(b, 'cream'); }
    if (mine) { if (!this.menu) { this.ui.score(ev.score); this.ui.points(st.toScreen(b.p), ev, 'care'); } if (ev.q === Q.CREAM) this.snd.pat(); if (Math.random() < 0.3) st.char.mood('bliss', 0.6); }
  }

  // --- input ----------------------------------------------------------------
  move(x, y, touch) { const p = this.ptr; p.speed += Math.hypot(x - p.x, y - p.y); p.x = x; p.y = y; p.touch = touch; p.inside = true; }
  press() { this.last = null; this.ptr.down = true; this.fresh = true; this.said = false; }
  release(silent) {
    const b = this.target; this.ptr.down = false; this.target = null; this.ui.ring(null); if (this.ptr.touch) this.ptr.inside = false; this.grab = null;
    if (!b || silent || b.T.open && !b.open || b.type === 'big') return; const q = judge(b.charge); if (q > 0) { b.charge = 0; this.claim(b, q); }
  }
  /** What lies under the instrument: the big ones first, then the nearest. */
  under(hit) {
    let best = null, bd = 9, near = null, nd = 9; for (const b of this.bl.values()) { if (b.claimed || b.born < 0 || this.st.strip.covers(b.pos.x, b.pos.y)) continue; const d = b.pos.distanceTo(hit.pos); if (b.type === 'bh') { if (d < nd) { nd = d; near = b; } } else if (d < Math.max(b.T.r * 1.05, this.ptr.touch ? 0.1 : 0.075) && d < bd) { bd = d; best = b; } }
    return best && (bd < nd + 0.02 || bd < 0.05) ? best : nd < 0.045 ? near : best;
  }
  /** The first moment of a press. */
  begins(hit) {
    let b = this.under(hit), k = this.tool; const st = this.st;
    if (this.care && k !== 'wipe' && k !== 'cream') return;
    if (this.assist && b && !canTreat(k, b) && !['steam', 'wipe', 'cream'].includes(k)) { this.setTool(toolFor(b)); this.ptr.down = true; k = this.tool; }
    if (k === 'strip') { const s = st.strip; if (s.state === 'off') { if (Strip.fits(hit.pos)) { s.place(st.face); this.snd.pat(); this.dry = false; this.ui.say('dry'); } else this.ui.say('nose'); } else if (s.ready && Strip.fits(hit.pos)) this.grab = { strip: true, x: this.ptr.x, y: this.ptr.y, d: s.f * PEEL, v: 0, f0: s.f }; else if (s.state === 'on') this.ui.say('dry'); return; }
    if (!b || k === 'steam' || k === 'wipe' || k === 'cream') return;
    if (b.type === 'bh') { if (k === 'pin' || k === 'twz') this.ui.say('w_bh', 'loop'); return; }
    if (canTreat(k, b)) { if (k === 'pin' || (closed(b) && k !== 'loop' && k !== 'hand')) this.prick = { b, t: 0 }; else if (k === 'twz' && b.type !== 'gold') this.grab = { b, x: this.ptr.x, y: this.ptr.y, d: 0, v: 0 }; else this.target = b; return; }
    if (k === 'loop' && b.type === 'pim') { this.target = b; this.ui.say('w_pim', 'pin'); return; } // works, but it will bleed
    if (k !== 'vac' && b.open !== 2 && (k !== 'hand' || b.type === 'cyst')) this.ouch(b, why(b)); else this.ui.say(why(b), toolFor(b));
  }
  ouch(b, why) { if (b) { b.sore = 1.4; b.ext = 0; } this.target = this.grab = null; this.ui.ring(null); this.snd.ouch(); this.snd.buzz([60, 40, 60]); this.st.shake = 0.6; this.st.char.mood('ouch', 0.8); this.st.nudge.set((Math.random() - 0.5) * 0.09, -0.05); this.combo = 0; if (!this.menu) this.ui.ouch([this.ptr.x, this.ptr.y - 30]); if (why) this.ui.say(why, b && toolFor(b)); this.o.claim(b?.id || 0, Q.OUCH); }

  remote(id, p) { if (!this.active) return; const h = this.hand(id); if (!h) return; if (p === 0) { h.goal = null; h.down = false; return; } h.goal = V(p); const f = this.st.face; if (f) h.gn = V(f.normal(p[0], p[1])); h.down = !!p[3]; if (TOOLS[p[4]]) h.set(TOOLS[p[4]]); h.seen = this.st.time; }
  hand(id) { let h = this.hands.get(id); if (!h) { const pl = this.players.get(id); if (!pl || this.hands.size >= MAX_PRESS) return null; h = new Tool(this.st.root, GLOVES[pl.color].c); this.hands.set(id, h); } return h; }
  setPlayers(list) { if (!this.active) return; const m = new Map(list.map((p) => [p.id, p])); for (const [id, h] of this.hands) if (!m.has(id)) { h.dispose(); this.hands.delete(id); } this.players = m; }

  // --- per frame -------------------------------------------------------------
  /** Height of the bump under a tool tip, so that it rests on top. */
  bump(p) { let h = 0; for (const b of this.bl.values()) if (b.H) { const d = b.pos.distanceTo(p); if (d < b.R * 2) h += b.H * Math.exp((-2 * d * d) / (b.R * b.R)) + (b.dome || 0) * Math.max(0, 1 - (d * d) / (b.R * b.R * 0.18)); } return h; }
  frame(dt) {
    const st = this.st, P = this.ptr, snd = this.snd; if (this.active) st.madT = this.menu ? 0 : this.pain; if (!this.active || !st.face) { st.update(dt, null); return null; }
    this.stun = Math.max(0, this.stun - dt); if (this.steamT > 0 && (this.steamT -= dt) <= 0) st.wetT = 0;
    const hit = P.inside || P.down ? st.pick(P.x, P.y) : null, can = this.live && !this.stop && this.stun <= 0 && !this.paused && !this.turning, moving = clamp(P.speed / 14); P.speed = 0; this.onFace = !!hit;
    let down = P.down && !!hit && can;
    if (down && !this.fresh && !this.target && !this.grab && !this.prick && ['hand', 'pin', 'loop', 'twz'].includes(this.tool)) { const b = this.under(hit); if (b && b.type !== 'bh' && b !== this.last && b.sore <= 0 && canTreat(this.tool, b)) { this.last = b; this.fresh = true; } } // sliding onto a spot works too
    if (down && this.fresh) { this.fresh = false; this.begins(hit); down = P.down; }
    const me = this.hand(this.me), k = this.tool, soft = this.steamT > 0 ? 1.4 : 1, G = this.grab; if (!me) return 0; me.set(k);
    const held = G?.b || this.prick?.b || (down ? this.target : null), show = hit && (!P.touch || P.down) && !this.paused && !this.turning; me.fill = this.fill = Math.max(0, this.fill - dt * 0.01);
    if (G?.b?.noodle) me.len = G.b.noodle.len * 0.57; if (me.pad) me.pad.visible = st.strip.state === 'off';
    me.pull = G?.b ? damp(me.pull, G.b.ext, 24, dt) : damp(me.pull, 0, 12, dt);
    me.update(dt, held ? held.pos : show ? hit.pos : null, held ? held.n : hit?.n || me.n, !!G || !!this.prick || down, st.right(), st.up(), P.touch); if (this.mouth) me.mouth(this.mouth);
    for (const [id, h] of this.hands) if (id !== this.me) { if (st.time - (h.seen || 0) > 3) { h.goal = null; h.down = false; } h.update(dt, h.goal, h.gn, h.down, st.right(), st.up(), false); }
    let i = 0; for (const h of this.hands.values()) { st.char.disp(st.face.vertex(h.pos.x, h.pos.y), h.off); st.setPress(i++, h.pos, PRESS[h.kind] || NONE, h.press * Math.min(1, h.scale) * (1 - h.pull)); h.off.addScaledVector(h.n, this.bump(h.pos) * (h.kind === 'loop' || h.kind === 'hand' ? 1 - h.press : 1) + st.heightAt(h.pos) * (h.kind === 'loop' || h.kind === 'vac' ? 0.2 : 1)); } for (; i < MAX_PRESS; i++) st.setPress(i, null, null, 0);

    let work = 0, ring = null; const fire = st.feverOn ? 1.35 : 1;
    // needle
    if (this.prick) { const p = this.prick; p.t += dt / (p.b.type === 'cyst' ? 0.34 : 0.13); if (p.t >= 1) { const b = p.b; this.prick = null; if (this.bl.has(b.id)) { this.claim(b, closed(b) ? Q.OPEN : Q.PERFECT); if (this.assist && closed(b) === false && b.T.ok && P.down) { this.tool = 'loop'; this.ui.tool('loop'); this.target = b; } } } }
    // loop: hold until it is empty
    const tg = this.target;
    if (tg && down) {
      const shut = closed(tg), vac = k === 'vac', burst = k === 'hand' && (shut || tg.type === 'big'); tg.charge += (dt * soft * fire) / (burst ? (shut ? 0.7 : 1.1) : shut ? 1.4 : tg.type === 'gold' ? 0.5 : 1); if (tg.type === 'big') tg.ext = Math.max(tg.ext, tg.charge); work = 1; if (Math.random() < dt * 4) st.char.mood('wince', 0.3);
      if (tg.type === 'gold') { if (tg.charge >= 1) { tg.charge = 0; this.target = null; this.claim(tg, Q.PERFECT); } } else if (burst) { if (tg.charge >= 1) { tg.charge = 0; this.target = null; this.claim(tg, shut ? Q.OK : Q.PERFECT); } } else if (vac && tg.charge >= 0.45) { tg.charge = 0; this.claim(tg, Q.OK); }
      else if (tg.charge >= 1) { tg.charge = 0; if (tg.type !== 'cyst') this.target = null; this.claim(tg, Q.BLEED); } // held to the end: it always comes out, but it bleeds
      if (!shut && !vac && !burst && tg.type !== 'gold') { const ok = tg.charge >= SWEET[0] && tg.charge <= SWEET[1]; if (ok && !tg.rang) { this.snd.ready(); this.snd.buzz(10); } tg.rang = ok; }
      if (this.target) ring = [tg.p.clone().addScaledVector(tg.n, 0.03), tg.charge, shut || vac || burst || tg.type === 'gold' ? [0, 0] : SWEET, shut && !burst];
    } else if (tg && !P.down) this.target = null;
    // tweezers and strip: pull, but not too fast
    if (G) {
      const d = (Math.hypot(P.x - G.x, P.y - G.y) / unit()), v = Math.max(0, d - (G.px || 0)) / Math.max(dt, 0.008); G.px = d; G.v = damp(G.v, v, 12, dt); const lim = (G.strip ? 1.9 : 1.5) * soft;
      if (G.b) {
        const b = G.b, need = PULL[b.type]; b.ext = Math.max(b.ext, clamp(d / need)); work = clamp(G.v * 2); if (G.v > lim && b.ext > 0.3 && b.ext < 1) { snd.rip(); this.ouch(b, 'slow'); P.down = false; } else if (b.ext >= 1) { this.grab = null; P.down = false; this.claim(b, Q.PERFECT); } else if (d < 0.01 && (G.w = (G.w || 0) + dt) > 0.6) { G.w = -9; this.ui.say('pull'); }
        if (this.grab) ring = [b.p.clone(), b.ext, [0, 0], G.v > lim * 0.7];
      } else {
        const s = st.strip, f = clamp(G.f0 + d / PEEL); if (!s.f && d > 0.01) s.peel(P.x < G.x ? 1 : -1, 0.001); if (f > s.f && s.f) { if (Math.random() < (f - s.f) * 90) snd.crackle(); s.peel(s.dir, f); }
        const got = []; for (const b of this.bl.values()) if (b.type === 'bh' && !b.claimed && s.covers(b.pos.x, b.pos.y) && s.passed(b)) got.push(b); for (const b of got) { s.hold(b, b.s); b.pasted = true; this.claim(b, Q.PERFECT); }
        work = clamp(G.v); if (G.v > lim && s.f > 0.15 && s.f < 0.92) { snd.rip(); s.finish(); this.ouch(null, 'slow'); P.down = false; } else if (s.f >= 1) { s.finish(); this.grab = null; P.down = false; snd.rip(); this.snd.buzz([20, 20, 40]); st.char.mood('wow', 0.9); st.shake = 0.3; st.pulse = 0.6; if (!this.menu) this.ui.strip(s.caught.length); }
      }
      if (!P.down) this.grab = null;
    }
    const sp = st.strip; if (sp.state === 'on') { if (!sp.ready && k === 'strip') ring ||= [sp.sample(0, 0.0, TMP).clone(), sp.t / DRY, [0, 0]]; else if (sp.ready && !this.dry) { this.dry = true; snd.ready(); this.ui.say('peel', 'strip'); } }
    // steam
    if (down && k === 'steam') { const m = me.mouth(TMP).clone(); if (Math.random() < dt * 34) st.steam.puff(m, me.n.clone().negate()); if (this.steamT < STEAM_TIME - 6) { this.steamP += dt / 1.1; ring = [hit.pos, this.steamP, [0, 0]]; if (this.steamP >= 1) { this.steamP = 0; this.o.claim(0, Q.STEAM); } } } else this.steamP = Math.max(0, this.steamP - dt);
    // cloth and cream
    if (down && (k === 'wipe' || k === 'cream')) { const want = k === 'wipe' ? 1 : 2, R = this.care ? 0.2 : 0.14; let raw = 0; for (const b of this.scars.values()) { if (b.pos.distanceTo(hit.pos) > R) continue; if (b.care === want && !b.asked) { b.asked = want; this.o.claim(b.id, k === 'wipe' ? Q.WIPE : Q.CREAM); } else if (k === 'cream' && b.care === 1) raw++; if (b.care > want || (b.asked && b.asked < want)) b.asked = 0; } if (raw && !this.said) { this.said = true; this.ui.say('first', 'wipe'); } if (moving > 0.3 && Math.random() < dt * 9) snd.swipe(); }
    for (const b of this.scars.values()) if (b.asked === 1 && b.care === 2) b.asked = 0;
    // vacuum: too long in one place leaves a hickey
    if (down && k === 'vac') { this.suckT = moving > 0.25 ? Math.max(0, this.suckT - dt * 2) : this.suckT + dt; } else this.suckT = Math.max(0, this.suckT - dt * 2);
    const R = k === 'vac' ? 0.105 : 0.072, eats = down && can && !tg && !this.care && (k === 'loop' || k === 'vac' || k === 'hand'), pops = [];
    for (const b of this.bl.values()) {
      b.born += dt; b.sore = Math.max(0, b.sore - dt); b.kick = damp(b.kick, 0, 8, dt); b.gape = damp(b.gape, Math.min(1, b.open), 9, dt); if (b.born < 0) continue;
      if (b.type !== 'bh') { if (b !== this.target) b.charge = Math.max(0, b.charge - dt * 0.45); if (b !== G?.b && b !== this.target && pulls(b)) b.ext = Math.max(0, b.ext - dt * 1.5); continue; }
      if (b.claimed || sp.covers(b.pos.x, b.pos.y)) continue;
      let rate = 0; if (eats) { const d = b.pos.distanceTo(hit.pos); if (d < R) rate = (k === 'vac' ? 3.4 : 3.2) * (1.15 - 0.5 * (d / R)) * soft * fire * clamp(me.press * 1.3); }
      let other = 0; for (const [id, h] of this.hands) if (id !== this.me && h.down && h.pos.distanceTo(b.pos) < 0.08) other = 1;
      if (rate) { b.ext += dt * rate; work = 1; if (k === 'vac') this.suckT = Math.max(0, this.suckT - dt * 1.5); } else if (other) b.ext = Math.min(0.85, b.ext + dt); else b.ext = Math.max(0, b.ext - dt * 0.4);
      if (rate && b.ext >= 1) pops.push(b);
    }
    for (const b of pops) this.claim(b, Q.PERFECT);
    if (this.suckT > 1.9) { this.suckT = 0; this.ouch(null, 'hickey'); }
    snd.squish(G ? 0.7 : down && (k === 'loop' || k === 'hand') ? me.press : 0, work ? 1 : 0.15 * moving); snd.motor(down && k === 'vac' ? 1 : 0, work > 0); snd.steamOn(down && k === 'steam' ? 1 : 0);

    this.draw(dt); if (ring && ring[1] > 0) this.ui.ring(st.toScreen(ring[0]), ring[1], ring[2], ring[3]); else this.ui.ring(null);
    { const b = hit && !down && !G && !this.care && !this.menu ? this.under(hit) : null; this.ui.need(b && !canTreat(k, b) ? toolFor(b) : null); }
    if (this.left >= 0 && !this.stop && !this.care && this.live && !this.paused) { this.left = Math.max(0, this.left - dt); const s = Math.ceil(this.left); if (s !== this.lastSec) { this.lastSec = s; if (s <= 5 && s > 0 && !this.menu) snd.tick(); } }

    if (this.menu) { st.view.tyaw = P.touch ? 0 : ((P.x / innerWidth) * 2 - 1) * 0.3; st.view.tpitch = P.touch ? 0 : -((P.y / innerHeight) * 2 - 1) * 0.13; } // the head turns a little towards the mouse
    st.update(dt, hit ? [hit.pos.x, hit.pos.y] : P.touch ? null : [(P.x / innerWidth) * 2 - 1, 1 - (P.y / innerHeight) * 2]);
    this.focus = P.touch && P.down && this.onFace && !this.turning && !G?.strip ? (held ? st.toScreen(held.p) : [P.x, P.y]) : null; // what the magnifier shows
    const at = held ? held.pos : hit?.pos; return at && show ? [...at.toArray().map((v) => Math.round(v * 1000) / 1000), down || G ? 1 : 0, TOOLS.indexOf(k)] : 0;
  }
  draw(dt) {
    const st = this.st, marks = [], t = st.time;
    for (const b of this.bl.values()) {
      const grow = b.born < 0 ? 0 : 1 - Math.pow(1 - clamp(b.born / 0.35), 3), h = st.heightAt(b.pos), c = b.charge; st.char.disp(b.v, b.d); let H = 0, red = 0, dome = 0; // sits on the moving skin
      if (b.type === 'pim') { H = 0.017 + c * 0.012 - b.kick * 0.016; red = 0.5 + c * 0.25; dome = 0.012; }
      else if (b.type === 'cyst') { H = (b.open === 2 ? 0.02 + b.ext * 0.03 : 0.036 + b.hp * 0.0055) + c * 0.016 - b.kick * 0.022 + Math.sin(t * 5.2) * 0.0009; red = 0.55 + c * 0.2; }
      else if (b.type === 'hair') { H = 0.009 + b.ext * 0.012; red = 0.42; } else if (b.type === 'big') { H = 0.008 + b.ext * 0.016; red = 0.3; }
      H *= grow; b.H = H; b.dome = dome; if (H || b.sore) marks.push({ pos: b.pos, R: b.R, h: H, red: grow * (red + b.sore * 0.3), white: 0 });
      b.p.copy(b.pos).add(b.d).addScaledVector(b.n, h); const heat = b.T.ok && c >= SWEET[0] && c <= SWEET[1] ? 1 : 0;
      b.pool?.put(b.slot, b.type, b.p, b.n, { seed: b.s, charge: b.T.ok && b.open !== 2 ? c : b.ext, grow: grow * (b.type === 'bh' && b.claimed ? 0.01 : 1), swell: H, open: b.gape, heat, R: b.R }); if (H) b.p.addScaledVector(b.n, H * 0.85);
      if (b.type === 'gold' && Math.random() < dt * 9) st.parts.sparkle(b.p, b.n, 1, 0.4, ['#ffe27a', '#fff']);
      // matter wells up while it is worked on
      const kind = b.open === 2 ? 'sac' : MATTER[b.type], flow = b.type === 'bh' || b.open === 2 || b.type === 'big' || b.type === 'hair' ? b.ext * 0.97 : b.type === 'gold' ? c : b.open ? smooth(0.04, SWEET[0], c) * 0.96 + (c < 0.04 ? 0 : 0.02) : 0;
      if (kind && flow > 0.02 && !b.claimed) { b.noodle ||= st.noodles.add(b.p.toArray(), b.n, b.s + b.hp, kind); if (b.noodle) { b.noodle.grow = flow; b.noodle.pos.copy(b.p); } } else if (b.noodle && !b.noodle.fly && !b.noodle.suck) { st.noodles.drop(b.noodle); b.noodle = null; }
    }
    // the last ones give themselves away
    if (this.live && !this.menu && (this.glint = (this.glint || 0) - dt) < 0) { this.glint = 0.55; const l = [...this.bl.values()].filter((b) => b.type !== 'gold' && !b.claimed && b.born > 0); if (l.length <= 4) for (const b of l) st.parts.sparkle(b.p.clone().addScaledVector(b.n, 0.03), b.n, 2, 0.25, SPARK); }
    for (const b of this.scars.values()) {
      b.age += dt; const h = st.heightAt(b.pos); st.char.disp(b.v, b.d); b.p.copy(b.pos).add(b.d).addScaledVector(b.n, h); const cream = b.care === 3, small = b.type === 'bh', f = cream ? 0.25 * (1 - clamp(b.age / 2.5)) : b.care === 2 ? 0.45 : 1 - 0.45 * clamp(b.age / 8);
      if (cream && b.age > 3.2) { this.free(b); this.scars.delete(b.id); continue; }
      if (!small && f > 0.02) marks.push({ pos: b.pos, R: b.R, h: b.type === 'cyst' ? 0.01 * f : 0.003 * f, red: 0.5 * f, white: 0 });
      b.pool?.put(b.slot, b.kind, b.p, b.n, { seed: b.s, charge: cream ? clamp(b.age / 3) : 1 - f, grow: Math.min(1, b.age * 6 + 0.3), swell: small ? 0 : (b.type === 'cyst' ? 0.01 : 0.003) * f, open: b.blood || 0, heat: 0, R: b.R });
    }
    st.setMarks(marks);
  }
}
