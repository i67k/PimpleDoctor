// All sound is synthesised with WebAudio; there are no audio files.
import { clamp } from './util.js';

const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

export class Sound {
  constructor() { this.ctx = null; this.sfxOn = true; this.musicOn = true; this.vibrateOn = true; this.heat = 0; this.voice = 1; }
  /** Must be called from a user gesture. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = this.ctx = new AC(), comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(c.destination);
      this.sfx = c.createGain(); this.sfx.connect(comp); this.mus = c.createGain(); this.mus.connect(comp);
      const n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // a tiny room, so pops do not sound dry
      const ir = c.createBuffer(2, c.sampleRate * 0.5, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 4; }
      const rv = c.createConvolver(); rv.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.16; this.sfx.connect(rv); rv.connect(rg); rg.connect(comp);
      this.initSquish(); this.initMotor(); this.apply(); this.step = 0; this.next = c.currentTime + 0.1; setInterval(() => this.schedule(), 40);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  apply() { if (!this.ctx) return; const t = this.ctx.currentTime; this.sfx.gain.setTargetAtTime(this.sfxOn ? 0.9 : 0, t, 0.02); this.mus.gain.setTargetAtTime(this.musicOn ? 0.3 : 0, t, 0.1); }
  sleep(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }
  buzz(p) { if (this.vibrateOn) try { navigator.vibrate?.(p); } catch { /* not supported */ } }

  tone(o) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), g = c.createGain(), s = c.createOscillator();
    s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || o.d));
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.v || 0.3, t + (o.a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    s.connect(g); g.connect(o.bus || this.sfx); s.start(t); s.stop(t + o.d + 0.03);
  }
  hiss(o) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.d); f.Q.value = o.q || 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.v || 0.3, t + (o.a || 0.003)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    s.connect(f); f.connect(g); g.connect(o.bus || this.sfx); s.start(t, Math.random()); s.stop(t + o.d + 0.03);
  }
  initSquish() { // wet, creaking loop that follows the finger pressure
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = this.sqF = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 5; f.frequency.value = 400;
    const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 1900; const g = this.sqG = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(f2); f2.connect(g); g.connect(this.sfx); s.start();
  }
  squish(p, moving) { if (!this.ctx) return; const t = this.ctx.currentTime; this.sqG.gain.setTargetAtTime(p > 0.05 ? (0.05 + moving * 0.26) * p * (0.55 + Math.random() * 0.75) : 0, t, 0.025); this.sqF.frequency.setTargetAtTime(260 + p * 380 + Math.random() * 380 * moving, t, 0.03); }

  /** Suction motor and hissing steam, both follow a 0..1 level. */
  initMotor() {
    const c = this.ctx, g = this.moG = c.createGain(), o = this.moO = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(); g.gain.value = 0; o.type = 'sawtooth'; o2.type = 'triangle'; o.frequency.value = 92; o2.frequency.value = 185; f.type = 'lowpass'; f.frequency.value = 520; o.connect(f); o2.connect(f); f.connect(g); g.connect(this.sfx); o.start(); o2.start();
    const s = c.createBufferSource(), h = this.moH = c.createBiquadFilter(), a = this.moA = c.createGain(); s.buffer = this.noise; s.loop = true; h.type = 'bandpass'; h.frequency.value = 1500; h.Q.value = 0.9; a.gain.value = 0; s.connect(h); h.connect(a); a.connect(this.sfx); s.start();
  }
  motor(p, sealed) { if (!this.ctx) return; const t = this.ctx.currentTime; this.moG.gain.setTargetAtTime(p * 0.13, t, 0.05); this.moO.frequency.setTargetAtTime(88 + p * (sealed ? 14 : 40), t, 0.06); this.air = p; this.moH.frequency.setTargetAtTime(sealed ? 800 : 1700, t, 0.05); this.moA.gain.setTargetAtTime(p * (sealed ? 0.06 : 0.12) + (this.st || 0) * 0.17, t, 0.05); }
  steamOn(p) { this.st = p; if (this.ctx && !this.air) { const t = this.ctx.currentTime; this.moH.frequency.setTargetAtTime(4200, t, 0.05); this.moA.gain.setTargetAtTime(p * 0.17, t, 0.08); } }
  prick() { this.hiss({ f: 5200, to: 1800, d: 0.035, v: 0.3, q: 2 }); this.tone({ f: 900, to: 240, d: 0.05, v: 0.16 }); }
  pluck(big) { this.tone({ f: big ? 170 : 420, to: big ? 620 : 1500, d: 0.09, v: 0.4 }); this.hiss({ f: 1600, to: 500, d: 0.09, v: 0.25, q: 2 }); if (big) this.splat(0.6); }
  slurp() { this.hiss({ f: 700, to: 2600, d: 0.09, v: 0.22, q: 5 }); this.tone({ f: 260, to: 760, d: 0.07, v: 0.12 }); }
  crackle(v = 1) { this.hiss({ f: 1800 + Math.random() * 3200, d: 0.018 + Math.random() * 0.02, v: 0.22 * v, q: 3 }); }
  rip() { this.hiss({ f: 900, to: 5200, d: 0.2, v: 0.6, q: 0.8 }); }
  pat() { this.hiss({ type: 'lowpass', f: 900, to: 260, d: 0.12, v: 0.4 }); }
  swipe() { this.hiss({ f: 2100, to: 1100, d: 0.1, v: 0.1, q: 0.8 }); }
  ready() { this.tone({ f: hz(84), d: 0.12, v: 0.12, type: 'triangle' }); }

  pop(combo, big) { const n = PENTA[Math.min(combo, 40) % PENTA.length] + (combo > 10 ? 5 : 0), f = hz(60 + n);
    this.tone({ f: f * 0.55, to: f * 1.7, d: 0.085, glide: 0.055, v: big ? 0.5 : 0.34 }); this.hiss({ f: 2600, to: 700, d: 0.05, v: 0.2, q: 1.2 }); if (combo > 3) this.tone({ f: f * 2, d: 0.16, v: 0.05, type: 'triangle', at: 0.03 }); }
  splat(p = 1) { this.hiss({ type: 'lowpass', f: 2400, to: 180, d: 0.24, v: 0.55 * p, q: 3 }); this.tone({ f: 190, to: 52, d: 0.17, v: 0.5 * p }); this.hiss({ f: 1100, to: 340, d: 0.13, v: 0.25 * p, q: 4, at: 0.06 }); }
  perfect(combo) { const b = 72 + PENTA[combo % 5]; [0, 4, 7, 12].forEach((k, i) => this.tone({ f: hz(b + k), d: 0.3, v: 0.11, type: 'triangle', at: i * 0.035 })); }
  gold() { [0, 4, 7, 11, 14, 19].forEach((k, i) => this.tone({ f: hz(79 + k), d: 0.4, v: 0.1, type: 'sine', at: i * 0.045 })); }
  /** Formant voice: vowel = [f1, f2] */
  say(vow, f0, f1, d, v = 0.5) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createOscillator(), g = c.createGain(); s.type = 'sawtooth'; f0 *= this.voice; f1 *= this.voice; s.frequency.setValueAtTime(f0, t); s.frequency.linearRampToValueAtTime(f0 * 1.12, t + d * 0.25); s.frequency.linearRampToValueAtTime(f1, t + d);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.025); g.gain.setValueAtTime(v, t + d * 0.6); g.gain.linearRampToValueAtTime(0, t + d);
    for (const [a, b, amp, q] of [[vow[0], vow[2] || vow[0], 1, 7], [vow[1], vow[3] || vow[1], 0.55, 9]]) { const f = c.createBiquadFilter(), k = c.createGain(); f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(a, t); f.frequency.linearRampToValueAtTime(b, t + d); k.gain.value = amp; s.connect(f); f.connect(k); k.connect(g); }
    g.connect(this.sfx); s.start(t); s.stop(t + d + 0.02);
  }
  ouch() { this.hiss({ type: 'lowpass', f: 700, to: 120, d: 0.2, v: 0.5 }); this.say([760, 1250, 380, 850], 215, 140, 0.42, 0.75); }
  /** Sobbing: a long wail, short gasps, and sniffing it all back up. */
  cry(secs = 4) { const g = this.cryN = (this.cryN || 0) + 1, at = (ms, f) => setTimeout(() => { if (g === this.cryN) f(); }, ms); for (let t = 0; t < secs - 0.6; t += 1.75) { const w = 300 - t * 14; at(t * 1000, () => this.say([820, 1300, 420, 1100], w, w * 0.72, 0.95, 0.7)); for (let k = 0; k < 3; k++) at(t * 1000 + 1000 + k * 170, () => this.say([560, 1500, 480, 1300], w * 0.95, w * 0.85, 0.11, 0.42)); at(t * 1000 + 1560, () => { this.hiss({ f: 500, to: 1900, d: 0.2, v: 0.3, q: 3 }); this.tone({ f: 95, to: 210, d: 0.18, v: 0.16, type: 'sawtooth' }); }); } }
  aah() { this.say([720, 1150, 500, 900], 150, 185, 0.7, 0.4); }
  grunt() { this.say([400, 1500, 350, 1300], 135, 120, 0.16, 0.16); }
  click() { this.tone({ f: 340, to: 620, d: 0.07, v: 0.2 }); }
  count(n) { n ? this.tone({ f: hz(67), d: 0.18, v: 0.24, type: 'triangle' }) : [0, 4, 7].forEach((k) => this.tone({ f: hz(79 + k), d: 0.5, v: 0.14, type: 'triangle' })); }
  tick() { this.hiss({ f: 3200, d: 0.03, v: 0.18, q: 4 }); }
  fever(on) { if (on) { this.tone({ f: 130, to: 1050, d: 0.55, v: 0.16, type: 'sawtooth' }); this.hiss({ f: 400, to: 7000, d: 0.55, v: 0.18, q: 0.8 }); [0, 4, 7, 12, 16].forEach((k, i) => this.tone({ f: hz(69 + k), d: 0.6, v: 0.1, type: 'triangle', at: 0.36 + i * 0.03 })); } else this.tone({ f: 480, to: 130, d: 0.35, v: 0.12, type: 'triangle' }); }
  clear() { [0, 4, 7, 12, 16, 19].forEach((k, i) => this.tone({ f: hz(67 + k), d: 0.45, v: 0.14, type: 'triangle', at: i * 0.07 })); this.aah(); }
  win(good) { (good ? [0, 0, 0, 5, 9, 12] : [7, 5, 4, 0]).forEach((k, i) => this.tone({ f: hz(65 + k), d: 0.5, v: 0.16, type: 'triangle', at: i * (good ? 0.12 : 0.2) })); }

  /** Laid-back loop; gets busier with `heat` (0..1). */
  schedule() {
    const c = this.ctx; if (!c || c.state !== 'running') return; if (this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.14) {
      const s = this.step % 64, at = this.next - c.currentTime, bar = Math.floor(s / 16), q = s % 16, h = this.heat, bus = this.mus;
      const ch = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [55, 58, 62, 65]][bar], root = [29, 28, 26, 31][bar] + 12;
      if (this.musicOn) {
        if (q === 0 || q === 6 || (q === 11 && bar % 2)) ch.forEach((n, i) => { this.tone({ f: hz(n + 12), d: q ? 0.5 : 1.3, v: 0.085, at: at + i * 0.008, bus }); this.tone({ f: hz(n + 24), d: 0.22, v: 0.022, at: at + i * 0.008, bus }); });
        if ([0, 3, 8, 11, 14].includes(q)) this.tone({ f: hz(q === 14 ? root + 7 : root), d: 0.3, v: 0.4, type: 'triangle', at, bus });
        if (q === 0 || q === 8 || (q === 10 && bar === 3) || (h > 0.5 && q % 4 === 0)) this.tone({ f: 128, to: 42, d: 0.2, glide: 0.09, v: 0.75, at, bus });
        if (q === 4 || q === 12) this.hiss({ f: 1700, d: 0.14, v: 0.28, q: 0.7, at, bus });
        if (q % 2 === 0 || h > 0.5) this.hiss({ type: 'highpass', f: 7600, d: q % 4 === 2 ? 0.07 : 0.03, v: 0.09 + h * 0.05, at, bus });
        if (h > 0.5) this.tone({ f: hz(ch[(s * 3) % 4] + 24 + (s % 8 > 3 ? 12 : 0)), d: 0.13, v: 0.07, type: 'square', at, bus });
        else if (q % 4 === 2 && (s * 7) % 5 < 2) this.tone({ f: hz(ch[(s * 5) % 4] + 24), d: 0.4, v: 0.05, type: 'triangle', at, bus });
      }
      const len = 60 / (90 + clamp(h) * 26) / 4; this.next += len * (this.step % 2 ? 0.86 : 1.14); this.step++;
    }
  }
}
