// A room: who is in, what is being played, and who is in charge. The host runs
// the Match; everybody else sends claims and receives its events.
import { Net, NetError } from './net.js';
import { Match, Bot, MAX_PLAYERS, TOOLS } from './sim.js';
import { PATIENTS } from './patients.js';
import { makeRng, randomSeed } from './util.js';

const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PUBLIC = 6;
export const newCode = () => Array.from({ length: 4 }, () => CHARS[(Math.random() * CHARS.length) | 0]).join('');
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
const COLORS = 8;
const BOTS = ['Quetschi', 'Dr. Plopp', 'Poreline'];
export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 14) || 'Doc';

/** Runs one match, for a single player or on behalf of a room. */
export class Referee {
  constructor(o, emit) { // o: mode, seed, level, patients(ids), players[{id,bot}], cd
    this.o = o; this.emit = emit;
    this.match = new Match({ mode: o.mode, seed: o.seed, level: o.level, patients: o.patients, more: Object.fromEntries(PATIENTS.map((p) => [p.id, p.more])) }, emit);
    this.bots = []; for (const p of o.players) { this.match.addPlayer(p.id); if (p.bot) this.bots.push(new Bot(p.id, this.match, 0.25 + Math.random() * 0.45, makeRng(randomSeed()))); }
    this.cd = o.cd ?? 3; this.cdT = 0; this.sync = 0; this.live = false; this.paused = false; this.last = performance.now();
    this.timer = setInterval(() => this.step(), 40);
  }
  step() {
    const now = performance.now(); let dt = Math.min(2, (now - this.last) / 1000); this.last = now; if (this.paused || this.match.over) return;
    if (!this.live) { this.cdT -= dt; if (this.cdT <= 0) { this.emit({ t: 'cd', n: this.cd }); if (this.cd-- <= 0) { this.live = true; this.match.start(); } else this.cdT = 0.8; } return; }
    while (dt > 0 && !this.match.over) { const d = Math.min(0.05, dt); this.match.tick(d); for (const b of this.bots) b.tick(d); dt -= d; }
    this.sync += 1; if (this.sync % 10 === 0 && !this.match.over) this.emit({ t: 'sync', left: Number.isFinite(this.match.left) ? Math.round(this.match.left * 100) / 100 : -1, scores: this.match.scores(), stop: this.match.pause > 0 });
  }
  claim(pid, id, q) { if (this.live && !this.paused) this.match.claim(pid, id, q); }
  stop() { clearInterval(this.timer); this.match.over = true; }
}

export class Room {
  constructor(ui) { this.ui = ui; this.reset(); } // ui: {update, start, event, cursor, emote, status, left}
  reset() { this.players = []; this.code = ''; this.pub = false; this.isHost = false; this.mode = 'duel'; this.phase = 'lobby'; this.me = null; this.ref = null; this.auto = null; this.net = null; this.gone = false; this.startInfo = null; }
  handlers() { return { onJoin: () => {}, onData: (f, d) => (this.isHost ? this.hostData(f, d) : this.clientData(d)), onLeave: (id) => this.dropPlayer(id), onHostLost: () => this.recover() }; }

  async create(profile, code = newCode(), pub = false) {
    this.reset(); this.profile = profile; const run = this.run = {}; const net = new Net(this.handlers()); await net.host(code);
    if (this.run !== run) { net.close(); throw new NetError('cancelled'); }
    this.becomeHost(net, code, pub);
  }
  becomeHost(net, code, pub) {
    this.net = net; this.code = code; this.pub = pub; this.isHost = true; this.me = net.id; this.phase = 'lobby'; this.ref = null;
    this.players = [{ id: this.me, name: cleanName(this.profile.name), color: this.freeColor(this.profile.color) }]; this.changed();
  }
  async join(profile, code) {
    this.reset(); this.profile = profile; const run = this.run = {}; await this.connect(code, run);
  }
  async connect(code, run) {
    const net = new Net(this.handlers()); this.code = code; this.pub = code.startsWith('PUB');
    await net.join(code); if (this.run !== run) { net.close(); throw new NetError('cancelled'); }
    this.net = net; this.isHost = false; this.me = net.id;
    await new Promise((res, rej) => { const t = setTimeout(() => rej(new NetError('blocked')), 8000); this.welcome = (ok, why) => { clearTimeout(t); this.welcome = null; ok ? res() : rej(new NetError(why)); }; net.send('host', { t: 'hello', name: cleanName(this.profile.name), color: this.profile.color }); }).catch((e) => { net.close(); this.net = null; throw e; });
  }
  /** Public rooms have well-known names: take the first with a free seat, or open it. */
  async quick(profile) {
    for (let n = 1; n <= PUBLIC; n++) {
      const code = 'PUB' + n;
      for (let i = 0; i < 2; i++) {
        try { return await this.join(profile, code); } catch (e) { if (e.kind === 'full') break; if (e.kind === 'blocked') break; if (e.kind !== 'missing') throw e; }
        try { return await this.create(profile, code, true); } catch (e) { if (e.kind !== 'taken') throw e; }
      }
    }
    throw new NetError('busy');
  }
  freeColor(want) { const used = new Set(this.players.map((p) => p.color)); want = Number.isInteger(want) && want >= 0 && want < COLORS ? want : 0; for (let i = 0; i < COLORS; i++) if (!used.has((want + i) % COLORS)) return (want + i) % COLORS; return want; }
  get humans() { return this.players.filter((p) => !p.bot); }

  // --- host -----------------------------------------------------------------
  hostData(from, d) {
    const pl = this.players.find((p) => p.id === from);
    if (d.t === 'hello' && !pl) {
      if (this.players.length >= MAX_PLAYERS) { const bot = this.players.findIndex((p) => p.bot); if (bot >= 0 && this.phase === 'lobby') this.players.splice(bot, 1); else { this.net.send(from, { t: 'no', why: 'full' }); this.net.kick(from); return; } }
      this.players.push({ id: from, name: cleanName(d.name), color: this.freeColor(d.color) });
      const late = this.phase === 'play' && this.ref; if (late) this.ref.match.addPlayer(from);
      this.net.send(from, { t: 'hi', pub: this.pub }); this.changed();
      if (late) { this.net.send(from, { t: 'start', ...this.startInfo, players: this.players }); this.net.send(from, { t: 'snap', live: this.ref.live, ...this.ref.match.snapshot() }); }
      return;
    }
    if (!pl) return;
    if (d.t === 'c') { const now = Date.now(); if (now - (pl.t0 || 0) > 1000) { pl.t0 = now; pl.n = 0; } if (++pl.n <= 150 && Number.isInteger(d.id) && Number.isInteger(d.q)) this.ref?.claim(from, d.id, d.q); }
    else if (d.t === 'm' && validCursor(d.p)) this.moveCursor(from, d.p);
    else if (d.t === 'e' && Number.isInteger(d.n)) { this.net.all({ t: 'e', by: from, n: d.n }, from); this.ui.emote(from, d.n); }
  }
  moveCursor(id, p) { this.net.all({ t: 'm', by: id, p }, id); if (id !== this.me) this.ui.cursor(id, p); }
  dropPlayer(id) {
    const i = this.players.findIndex((p) => p.id === id); if (i < 0) return; const [p] = this.players.splice(i, 1);
    this.ref?.match.removePlayer(id); this.ui.status('left', p.name); this.changed();
  }
  roster() { return this.players.map(({ id, name, color, bot }) => ({ id, name, color, bot: bot ? 1 : 0 })); }
  changed() { this.net.all({ t: 'room', players: this.roster(), mode: this.mode, phase: this.phase, host: this.me }); this.hostId = this.me; this.autoStart(); this.ui.update(this); }
  autoStart() { // public rooms start on their own as soon as two people are in
    if (!this.pub) return; const ready = this.humans.length >= 2 && this.phase === 'lobby';
    if (ready && !this.auto) { let n = 12; const tick = () => { this.net.all({ t: 'auto', n }); this.ui.auto(n); if (n-- <= 0) { this.clearAuto(); this.start(); } }; this.auto = setInterval(tick, 1000); tick(); } else if (!ready && this.auto) { this.clearAuto(); this.net.all({ t: 'auto', n: -1 }); this.ui.auto(-1); }
  }
  clearAuto() { clearInterval(this.auto); this.auto = null; }
  setMode(m) { if (this.isHost && this.phase === 'lobby' && (m === 'duel' || m === 'team')) { this.mode = m; this.changed(); } }
  addBot() { if (!this.isHost || this.players.length >= MAX_PLAYERS) return; const used = this.players.filter((p) => p.bot).map((p) => p.name), name = BOTS.find((b) => !used.includes(b)); if (!name) return; this.players.push({ id: 'bot' + randomSeed(), name, color: this.freeColor((Math.random() * COLORS) | 0), bot: 1 }); this.changed(); }
  removeBot(id) { const i = this.players.findIndex((p) => p.id === id && p.bot); if (this.isHost && i >= 0) { this.players.splice(i, 1); this.changed(); } }
  start() {
    if (!this.isHost || this.phase !== 'lobby') return; this.clearAuto(); this.phase = 'play';
    const rng = makeRng(randomSeed()), order = PATIENTS.map((p) => p.id); for (let i = order.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
    const info = this.startInfo = { mode: this.mode, patients: this.mode === 'team' ? order : [order[0]], cd: 3 };
    this.changed(); this.net.all({ t: 'start', ...info, players: this.roster() }); this.ui.start({ ...info, players: this.roster(), me: this.me });
    this.ref?.stop(); this.ref = new Referee({ ...info, seed: randomSeed(), players: this.players }, (ev) => { this.net.all({ t: 'ev', ev }); this.ui.event(ev); if (ev.t === 'end') { this.phase = 'lobby'; const r = this.ref; setTimeout(() => r?.stop(), 0); this.ref = null; this.phaseEnd(); } });
    this.botT = setInterval(() => { if (!this.ref) return clearInterval(this.botT); for (const b of this.ref.bots) if (this.ref.live) this.moveCursor(b.id, [...b.pos.map((v) => Math.round(v * 1000) / 1000), b.down ? 1 : 0, TOOLS.indexOf(b.tool)]); }, 90);
  }
  phaseEnd() { this.net.all({ t: 'room', players: this.roster(), mode: this.mode, phase: 'lobby', host: this.me }); this.ui.update(this); if (this.pub) setTimeout(() => { if (this.isHost && this.phase === 'lobby') this.autoStart(); }, 6000); }

  // --- guest ----------------------------------------------------------------
  clientData(d) {
    if (d.t === 'hi') { this.pub = !!d.pub; this.welcome?.(true); }
    else if (d.t === 'no') this.welcome?.(false, 'full');
    else if (d.t === 'room' && Array.isArray(d.players)) { this.players = d.players.slice(0, MAX_PLAYERS).map((p) => ({ id: String(p.id), name: cleanName(p.name), color: (p.color | 0) % COLORS, bot: !!p.bot })); this.mode = d.mode === 'team' ? 'team' : 'duel'; this.phase = d.phase; this.hostId = d.host; this.ui.update(this); }
    else if (d.t === 'start' && Array.isArray(d.patients)) this.ui.start({ mode: d.mode === 'team' ? 'team' : 'duel', patients: d.patients.map(String), players: this.players, me: this.me });
    else if (d.t === 'ev' && d.ev) this.ui.event(d.ev);
    else if (d.t === 'snap') this.ui.event(d);
    else if (d.t === 'm' && validCursor(d.p)) this.ui.cursor(d.by, d.p);
    else if (d.t === 'e') this.ui.emote(d.by, d.n | 0);
    else if (d.t === 'auto') this.ui.auto(d.n | 0);
  }
  claim(id, q) { this.isHost ? this.ref?.claim(this.me, id, q) : this.net?.send('host', { t: 'c', id, q }); }
  cursor(p) { this.isHost ? this.moveCursor(this.me, p) : this.net?.send('host', { t: 'm', p }); }
  emote(n) { this.isHost ? this.net.all({ t: 'e', by: this.me, n }) : this.net?.send('host', { t: 'e', n }); }

  /** The host vanished: the longest-waiting guest reopens the room, the rest rejoin. */
  async recover() {
    if (this.gone) return; const run = this.run, code = this.code, pub = this.pub, order = this.players.filter((p) => !p.bot && p.id !== this.hostId).map((p) => p.id), rank = Math.max(0, order.indexOf(this.me));
    this.ui.status('hostlost'); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); await wait(300 + rank * 1600);
    for (let i = 0; i < 9 && this.run === run; i++) {
      try { await this.connect(code, run); this.ui.status('back'); return; } catch (e) { if (this.run !== run) return; if (e.kind === 'full') break;
        if (e.kind === 'missing' && (rank === 0 || i > 1 + rank)) { const net = new Net(this.handlers()); try { await net.host(code); if (this.run !== run) return net.close(); this.players = []; this.becomeHost(net, code, pub); this.ui.status('youhost'); return; } catch { net.close(); } } }
      await wait(900);
    }
    if (this.run === run) { this.leave(); this.ui.left(); }
  }
  leave() { this.run = null; this.gone = true; this.clearAuto(); clearInterval(this.botT); this.ref?.stop(); this.ref = null; this.net?.close(); this.net = null; this.players = []; }
}
const validCursor = (p) => p === 0 || (Array.isArray(p) && p.length === 5 && !!TOOLS[p[4]] && p.slice(0, 4).every((v) => Number.isFinite(v) && Math.abs(v) < 3));
