// One round as the player sees it: input, juice, HUD hooks. Rules live in sim.js.
import * as T from '../vendor/three.min.js';
import { Hand } from './fx.js';
import { patientById } from './patients.js';
import { TYPES, SWEET, judge } from './sim.js';
import { MAX_PRESS } from './skin.js';
import { GLOVES } from './store.js';
import { clamp, damp } from './util.js';

const CREAM = ['#fff3cf', '#ffe7ad', '#fbdc98', '#fffaf0'];
const SPARK = ['#fff6c9', '#ffffff', '#ffd45c'];
const V = (a) => new T.Vector3(a[0], a[1], a[2]);

export class Play {
  constructor(stage, sound, ui) { this.st = stage; this.snd = sound; this.ui = ui; this.bl = new Map(); this.fading = []; this.hands = new Map(); this.queue = []; this.busy = false; this.ptr = { x: innerWidth / 2, y: innerHeight / 2, down: false, inside: false, touch: false, speed: 0 }; this.active = false; this.menu = true; this.ready = Promise.resolve(); }

  begin(o) { // o: mode, me, players, patients, menu, claim, cursor
    this.end(); this.o = o; this.active = true; this.menu = !!o.menu; this.players = new Map(o.players.map((p) => [p.id, p])); this.me = o.me; this.left = -1; this.stop = true; this.total = 0; this.live = false; this.combo = 0; this.comboT = 0; this.lastSec = 99; this.st.cleanT = 0; this.queue.length = 0;
    this.gen = (this.gen || 0) + 1; this.switchTo(o.patients[0]);
    if (o.mode === 'team') this.st.prepare(patientById(o.patients[1]));
  }
  switchTo(id) { const g = this.gen; this.busy = true; return this.st.setPatient(patientById(id)).then(() => { if (g !== this.gen) return; this.snd.voice = patientById(id).voice; this.busy = false; this.flush(); }); }
  flush() { while (!this.busy && this.queue.length) this.handle(this.queue.shift()); }
  end() { this.active = false; this.release(true); for (const b of this.bl.values()) this.free(b); this.bl.clear(); for (const b of this.fading) this.free(b); this.fading.length = 0; for (const h of this.hands.values()) h.dispose(); this.hands.clear(); for (let i = 0; i < MAX_PRESS; i++) this.st.setPress(i, null, null, 0); this.st.feverOn = false; this.snd.heat = 0; this.snd.squish(0, 0); this.ui.ring(null); }

  // --- events from the referee ---------------------------------------------
  event(ev) { if (!this.active) return; if (this.busy) this.queue.push(ev); else this.handle(ev); }
  handle(ev) {
    const mine = ev.by === this.me, st = this.st;
    switch (ev.t) {
      case 'cd': if (!this.menu) { this.ui.count(ev.n); this.snd.count(ev.n); } if (!this.menu) this.st.view.tzoom = ev.n > 1 ? 1.75 : 1; if (ev.n === 0) this.live = true; break; // step back, then lean in
      case 'wave': if (st.char?.p.id !== ev.face) { this.queue.unshift(ev); this.switchTo(ev.face); return; } for (const b of [...this.bl.values()]) this.kill(b); this.total = ev.bl.length; ev.bl.forEach((a, i) => this.add(a, i * 0.012)); this.stop = false; this.live = true; st.cleanT = 0; break;
      case 'spawn': ev.bl.forEach((a) => this.add(a, 0)); this.ui.hint('gold'); break;
      case 'snap': this.left = ev.left; this.ui.scores(ev.scores); if (ev.live) { this.live = true; this.queue.unshift({ t: 'wave', face: ev.face, bl: ev.bl }); this.flush(); } break;
      case 'sync': this.left = ev.left; this.stop = ev.stop; this.ui.scores(ev.scores); break;
      case 'pop': this.onPop(ev, mine); break;
      case 'ouch': { const b = this.bl.get(ev.id); if (!mine) { if (b) b.sore = 1; st.char?.mood('ouch', 0.5); } else { this.combo = 0; this.ui.combo(0); } break; }
      case 'combo': if (mine) { this.combo = 0; this.ui.combo(0); } break;
      case 'fever': if (mine) { st.feverOn = !!ev.on; this.snd.heat = ev.on ? 1 : 0; if (!this.menu) { this.snd.fever(ev.on); this.ui.fever(!!ev.on); } if (ev.on) { st.shake = 0.6; this.snd.buzz([30, 30, 60]); } } break;
      case 'gone': { const b = this.bl.get(ev.id); if (b) this.kill(b); break; }
      case 'clear': this.onClear(ev); break;
      case 'end': this.live = false; this.release(true); this.ui.end(ev); break;
    }
  }
  onClear(ev) {
    const st = this.st; this.stop = true; for (const b of [...this.bl.values()]) this.kill(b); st.cleanT = 1; st.pulse = 1; st.char.mood(Math.random() < 0.5 ? 'bliss' : 'happy', 1.6);
    st.parts.sparkle(new T.Vector3(0, 0, 1.15), new T.Vector3(0, 0, 1), 46, 0.8, SPARK, 1.7); if (!this.menu) { this.snd.clear(); this.ui.clear(ev); }
    if (this.o.mode === 'team') { const g = this.gen, i = this.o.patients.indexOf(ev.next), nx = this.o.patients[(i + 1) % this.o.patients.length]; st.prepare(patientById(ev.next)); setTimeout(() => { if (g === this.gen && this.active) { this.switchTo(ev.next).then(() => st.prepare(patientById(nx))); } }, 1050); }
  }
  add(a, delay) {
    const [id, type, x, y, z, s, hp] = a; if (!TYPES[type] || this.bl.has(id)) return; const pos = V([x, y, z]), n = V(this.st.face.normal(x, y));
    const b = { id, type, pos, n, s, hp, T: TYPES[type], ext: 0, charge: 0, sore: 0, born: -delay, gone: 0, claimed: false, p: pos.clone(), kick: 0 };
    const pim = type === 'pim' || type === 'cyst'; b.pim = pim;
    b.bead = pim ? this.st.heads.take('#fff0b8') : this.st.plugs.take(type === 'gold' ? '#ffb800' : ['#2b1a13', '#3a2418', '#1f1512'][s % 3]);
    if (type === 'cyst') { b.b2 = this.st.heads.take('#ffe9a0'); b.b3 = this.st.heads.take('#fff3c4'); }
    b.size = pim ? (type === 'cyst' ? 0.036 : 0.0175 + (s % 10) * 0.0007) : type === 'gold' ? 0.017 : 0.0092 + (s % 7) * 0.0008; b.v = this.st.face.vertex(x, y); b.d = new T.Vector3(); this.bl.set(id, b);
  }
  free(b) { const pool = b.pim ? this.st.heads : this.st.plugs; for (const k of ['bead', 'b2', 'b3']) { pool.release(b[k]); b[k] = undefined; } if (b.noodle && !b.noodle.fly) this.st.noodles.drop(b.noodle); b.noodle = null; }
  /** Takes a blemish out of play and lets its red mark fade. */
  kill(b) { this.bl.delete(b.id); this.free(b); if (b.pim) { b.gone = 0.0001; b.charge = 0; this.fading.push(b); } if (this.target === b) { this.target = null; this.ui.ring(null); } }

  // --- popping --------------------------------------------------------------
  claim(b, q) {
    if (q === 2 && !b.pim) { b.claimed = true; this.popNoodle(b, 1); this.combo++; this.snd.pop(this.combo, false); this.snd.buzz(8); this.st.char.mood('wince', 0.22); }
    this.o.claim(b.id, q);
  }
  popNoodle(b, power) {
    const st = this.st; let it = b.noodle; if (!it) it = st.noodles.add(b.p.toArray(), b.n, b.s, b.type === 'gold'); if (it) { st.noodles.launch(it, power); b.noodle = null; }
    st.parts.burst(b.p, b.n, 3, 0.5, b.type === 'gold' ? ['#ffc533'] : CREAM); if (b.type === 'gold') { st.parts.sparkle(b.p, b.n, 26, 1.2, ['#ffe27a', '#ffc533', '#fff']); st.pulse = 1; }
    st.plugs.release(b.bead); b.bead = undefined;
  }
  onPop(ev, mine) {
    const b = this.bl.get(ev.id), st = this.st, who = this.players.get(ev.by), col = GLOVES[who?.color ?? 0].c; if (!b) return; const at = b.p.clone().addScaledVector(b.n, 0.05);
    if (b.pim) {
      const big = b.type === 'cyst', dead = ev.hp <= 0, k = (ev.q === 2 ? 1 : 0.6) * (big ? 1.35 : 1) * (dead && big ? 1.5 : 1);
      st.parts.burst(b.p.clone().addScaledVector(b.n, 0.03), b.n, Math.round(26 * k), 0.75 + k * 0.45, CREAM); b.kick = 1; b.hp = ev.hp;
      if (mine) { this.snd.splat(Math.min(1, 0.55 + k * 0.4)); this.snd.pop(ev.combo, true); st.shake = Math.max(st.shake, 0.35 * k); this.snd.buzz(ev.q === 2 ? [12, 20, 28] : 16); if (ev.q === 2) { this.snd.perfect(ev.combo); st.parts.sparkle(at, b.n, 14, 1, SPARK); st.pulse = Math.max(st.pulse, 0.5); } if (big && dead && !this.menu) this.ui.splat(st.toScreen(b.p)); }
      st.char.mood(ev.q === 2 ? (Math.random() < 0.4 ? 'happy' : 'wow') : 'wince', 0.55);
    } else if (!b.claimed) { this.popNoodle(b, 0.8); st.char.mood('wince', 0.2); }
    if (b.type === 'gold' && mine) this.snd.gold();
    if (mine) { this.combo = ev.combo; this.comboT = 1; if (!this.menu) { this.ui.points(st.toScreen(at), ev, b.type); this.ui.combo(ev.combo, ev.m); this.ui.score(ev.score); } }
    else if (!this.menu) { this.ui.other(st.toScreen(at), ev.pts, col); if (b.claimed || (this.target === b && b.charge > 0.1 && ev.hp <= 0)) this.ui.stolen(who?.name); }
    if (ev.hp <= 0) { this.kill(b); let n = 0; for (const q of this.bl.values()) if (q.type !== 'gold') n++; st.cleanT = this.total ? 1 - n / this.total : 0; }
  }

  // --- input ----------------------------------------------------------------
  move(x, y, touch) { const p = this.ptr; p.speed += Math.hypot(x - p.x, y - p.y); p.x = x; p.y = y; p.touch = touch; p.inside = true; }
  press() { this.ptr.down = true; this.fresh = true; this.locked = false; }
  release(silent) {
    const b = this.target; this.ptr.down = false; this.target = null; this.ui.ring(null); if (this.ptr.touch) this.ptr.inside = false;
    if (!b || silent) return; const q = judge(b.charge);
    if (q > 0) { b.charge = 0; this.claim(b, q); }
  }
  acquire(hit) { // a pimple under the finger wins only if it is what the player aimed at
    let best = null, bd = 9, near = 9; for (const b of this.bl.values()) { if (b.claimed || b.born < 0) continue; const d = b.pos.distanceTo(hit.pos); if (b.pim) { if (b.sore <= 0.35 && d < bd) { bd = d; best = b; } } else near = Math.min(near, d); }
    const lim = best?.type === 'cyst' ? 0.17 : this.ptr.touch ? 0.12 : 0.1; if (best && bd < lim && (bd < near || bd < 0.06)) this.target = best;
  }
  ouch(b) { b.charge = 0; b.sore = 1.4; this.target = null; this.ptr.down = false; this.locked = true; this.ui.ring(null); this.snd.ouch(); this.snd.buzz([60, 40, 60]); this.st.shake = 0.8; this.st.char.mood('ouch', 0.8); this.st.nudge.set((Math.random() - 0.5) * 0.09, -0.05); this.combo = 0; if (!this.menu) this.ui.ouch(this.st.toScreen(b.p)); this.o.claim(b.id, -1); }

  remote(id, p) { if (!this.active) return; const h = this.hand(id); if (!h) return; if (p === 0) { h.goal = null; h.down = false; return; } h.goal = V(p); const f = this.st.face; if (f) h.gn = V(f.normal(p[0], p[1])); h.down = !!p[3]; h.seen = this.st.time; }
  hand(id) { let h = this.hands.get(id); if (!h) { const pl = this.players.get(id); if (!pl || this.hands.size >= MAX_PRESS) return null; h = new Hand(this.st.root, GLOVES[pl.color].c); h.goal = null; h.gn = new T.Vector3(0, 0, 1); this.hands.set(id, h); } return h; }
  setPlayers(list) { if (!this.active) return; const m = new Map(list.map((p) => [p.id, p])); for (const [id, h] of this.hands) if (!m.has(id)) { h.dispose(); this.hands.delete(id); } this.players = m; }

  // --- per frame -------------------------------------------------------------
  frame(dt) {
    const st = this.st, P = this.ptr; if (!this.active || !st.face) { st.update(dt, null); return null; }
    const hit = P.inside || P.down ? st.pick(P.x, P.y) : null, can = this.live && !this.stop, down = P.down && !!hit && !this.paused; const moving = clamp(P.speed / 14); P.speed = 0;
    const me = this.hand(this.me); if (me) { const show = hit && (!P.touch || P.down) && !this.paused; const tgt = this.target && down ? this.target.pos : show ? hit.pos : null; me.update(dt, tgt, this.target && down ? this.target.n : hit?.n || me.n, down, st.right(), false); }
    if (down && this.fresh && can) { this.acquire(hit); this.fresh = false; }
    for (const [id, h] of this.hands) if (id !== this.me) { if (st.time - h.seen > 3) { h.goal = null; h.down = false; } h.update(dt, h.goal, h.gn, h.down, st.right(), false); }
    let k = 0; for (const h of this.hands.values()) { st.char.disp(st.face.vertex(h.pos.x, h.pos.y), h.off); st.setPress(k++, h.pos, h.side.clone().multiplyScalar(h.gap), h.press * Math.min(1, h.scale)); } for (; k < MAX_PRESS; k++) st.setPress(k, null, null, 0);

    // squeeze
    let work = 0; const R = st.feverOn ? 0.2 : 0.135, tg = this.target;
    if (tg && down && can) {
      tg.charge += dt / (tg.type === 'cyst' ? 0.95 : 1.15); work = 1; if (Math.random() < dt * 5) st.char.mood('wince', 0.3); if (tg.charge >= 1) { tg.charge = 0; this.target = null; this.fresh = tg.type === 'cyst'; this.claim(tg, 1); } // held to the end: it always pops
    } else if (tg && !down && P.down) { this.release(false); P.down = true; }
    const pops = []; for (const b of this.bl.values()) {
      b.born += dt; b.sore = Math.max(0, b.sore - dt); b.kick = damp(b.kick, 0, 9, dt); if (b.born < 0) continue;
      if (b.pim) { if (b !== this.target) b.charge = Math.max(0, b.charge - dt * 1.8); }
      else if (!b.claimed) {
        let rate = 0; if (down && can && !tg) { const d = b.pos.distanceTo(hit.pos); if (d < R) rate = (st.feverOn ? 2.6 : 1.75) * (1.2 - 0.75 * (d / R)) * (b.type === 'gold' ? 1.25 : 1) * clamp(me.press * 1.3); }
        let other = 0; for (const [id, h] of this.hands) if (id !== this.me && h.down && h.pos.distanceTo(b.pos) < 0.1) other = 1;
        if (rate) { b.ext += dt * rate; work = 1; } else if (other) b.ext = Math.min(0.85, b.ext + dt); else b.ext = Math.max(0, b.ext - dt * 0.5);
        if (rate && b.ext >= 1) pops.push(b);
      }
    }
    for (const b of pops) this.claim(b, 2);
    this.snd.squish(down ? me.press : 0, work ? 1 : 0.25 * moving);

    this.draw(dt); this.fading = this.fading.filter((b) => { b.gone += dt; return b.gone < 2.4; });
    if (this.target && this.target.charge > 0) this.ui.ring(st.toScreen(this.target.p.clone().addScaledVector(this.target.n, 0.04)), this.target.charge, SWEET); else this.ui.ring(null);
    if (this.left >= 0 && !this.stop && this.live && !this.paused) { this.left = Math.max(0, this.left - dt); const s = Math.ceil(this.left); if (s !== this.lastSec) { this.lastSec = s; if (s <= 5 && s > 0 && !this.menu) this.snd.tick(); } }

    // the head turns a little towards the mouse
    if (!P.touch && !down && P.inside) { st.view.tyaw = ((P.x / innerWidth) * 2 - 1) * 0.3; st.view.tpitch = -((P.y / innerHeight) * 2 - 1) * 0.13; }
    if (P.touch) st.view.tyaw = st.view.tpitch = 0;
    st.update(dt, hit ? [hit.pos.x, hit.pos.y] : P.touch ? null : [(P.x / innerWidth) * 2 - 1, 1 - (P.y / innerHeight) * 2]);
    return down ? [...hit.pos.toArray().map((v) => Math.round(v * 1000) / 1000), 1] : hit && !P.touch ? [...hit.pos.toArray().map((v) => Math.round(v * 1000) / 1000), 0] : 0;
  }
  draw(dt) {
    const st = this.st, marks = [], t = st.time;
    const side = new T.Vector3();
    for (const b of this.bl.values()) {
      const grow = b.born < 0 ? 0 : 1 - Math.pow(1 - clamp(b.born / 0.35), 3), h = st.heightAt(b.pos); let lift = h; st.char.disp(b.v, b.d); // sits on the moving skin
      if (b.pim) {
        const hot = b.charge >= SWEET[0] && b.charge <= SWEET[1], over = b.charge > SWEET[1], c = b.charge, cy = b.type === 'cyst', wob = hot ? Math.sin(t * 42) * 0.0025 : 0;
        const H = ((cy ? 0.042 + b.hp * 0.004 : 0.026) + c * (cy ? 0.027 : 0.021) - b.kick * 0.03 + Math.sin(t * 2.4 + b.s) * 0.0016 + wob) * grow, r = b.T.r; lift += H * 0.93;
        marks.push({ pos: b.pos, R: r * (1 + c * 0.08), h: H, red: grow * (0.68 + c * 0.2 + b.sore * 0.3), white: 0.22 * grow + c * 0.35 });
        b.p.copy(b.pos).add(b.d).addScaledVector(b.n, lift); const s = b.size * grow * (1 + c * 0.55 - b.kick * 0.4);
        st.heads.put(b.bead, b.p, b.n, s, 0.62); if (hot !== b.hot || over !== b.over) { st.heads.color(b.bead, over ? '#ff8d5c' : hot ? '#fffdf0' : '#fff0b8'); b.hot = hot; b.over = over; }
        if (cy) { side.set(1, 0, 0).addScaledVector(b.n, -b.n.x).normalize(); for (const [k, u, v] of [['b2', 0.038, -0.025], ['b3', -0.033, -0.03]]) { const q = b.pos.clone().add(b.d).addScaledVector(side, u); q.y += v; const e = Math.exp((-2 * (u * u + v * v)) / (b.T.r * b.T.r)); q.addScaledVector(b.n, h + H * e * 0.93); st.heads.put(b[k], q, b.n, b.hp > (k === 'b2' ? 3 : 1) ? s * 0.62 : 0, 0.6); } }
      } else {
        b.p.copy(b.pos).add(b.d).addScaledVector(b.n, h);
        if (b.bead !== undefined) { const pulse = b.type === 'gold' ? 1 + 0.18 * Math.sin(t * 9) : 1; st.plugs.put(b.bead, b.p, b.n, b.size * grow * pulse * (1 + 0.25 * b.ext), b.type === 'gold' ? 0.7 : 0.4); }
        if (b.type === 'gold' && Math.random() < dt * 9) st.parts.sparkle(b.p, b.n, 1, 0.4, ['#ffe27a', '#fff']);
        if (b.ext > 0.02 && !b.claimed) { b.noodle ||= st.noodles.add(b.pos.toArray(), b.n, b.s, b.type === 'gold'); if (b.noodle) { b.noodle.grow = b.ext * 0.97; b.noodle.pos.copy(b.p); } } else if (b.noodle && !b.noodle.fly) { st.noodles.drop(b.noodle); b.noodle = null; }
      }
    }
    for (const b of this.fading) { const f = 1 - b.gone / 2.4; marks.push({ pos: b.pos, R: b.T.r * 0.85, h: -0.012 * f * f, red: 0.6 * f, white: 0 }); }
    st.setMarks(marks);
  }
}
