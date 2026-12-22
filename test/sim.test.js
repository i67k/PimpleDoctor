import test from 'node:test';
import assert from 'node:assert/strict';
import { Match, Bot, judge, multOf, COMBO_TIME, FEVER_TIME, TYPES, MAX_BLEMISHES } from '../js/sim.js';
import { makeFace, findSpot } from '../js/face.js';
import { PATIENTS } from '../js/patients.js';
import { makeRng } from '../js/util.js';

const faces = PATIENTS.slice(0, 3).map(makeFace);
function setup(mode = 'duel', extra = {}) {
  const ev = [];
  const m = new Match({ mode, seed: 7, faces, ...extra }, (e) => ev.push(e));
  m.addPlayer('a'); m.addPlayer('b'); m.start();
  return { m, ev, first: (type) => [...m.bl.values()].find((b) => b.type === type) };
}

test('timing window of a pimple', () => {
  assert.equal(judge(0.2), 0); assert.equal(judge(0.5), 1); assert.equal(judge(0.8), 2);
  assert.equal(judge(0.97), 1); assert.equal(judge(1.01), -1);
});

test('every patient has room for a full wave, always on allowed skin', () => {
  for (const p of PATIENTS) {
    const f = makeFace(p), rng = makeRng(3), taken = [];
    for (let i = 0; i < 46; i++) {
      const r = i < 10 ? TYPES.pim.r : TYPES.bh.r, q = findSpot(f, rng, r, taken);
      assert.ok(q, `${p.id} ran out of space at ${i}`);
      assert.ok(f.allowed(q)); assert.ok(Math.abs(f.sdf(...q)) < 0.01);
      taken.push({ pos: q, r });
    }
  }
});

test('the first claim wins, the second gets nothing', () => {
  const { m, ev, first } = setup(); const b = first('bh');
  assert.equal(m.claim('a', b.id, 2), true); assert.equal(m.claim('b', b.id, 2), false);
  assert.equal(ev.filter((e) => e.t === 'pop').length, 1);
  assert.equal(m.players.get('b').score, 0);
});

test('nonsense claims are ignored', () => {
  const { m, first } = setup(); const id = first('bh').id;
  for (const q of [99, NaN, undefined, '2', 0]) assert.equal(m.claim('a', id, q), false);
  assert.equal(m.claim('ghost', id, 2), false); assert.equal(m.claim('a', 'x', 2), false);
  assert.equal(m.players.get('a').score, 0);
});

test('combo grows, expires and breaks on ouch', () => {
  const { m } = setup(); const ids = [...m.bl.values()].filter((b) => b.type === 'bh').map((b) => b.id);
  for (let i = 0; i < 9; i++) m.claim('a', ids[i], 2);
  const p = m.players.get('a'); assert.equal(p.combo, 9); assert.equal(multOf(9), 2); assert.equal(p.score, 7 * 10 + 2 * 20);
  m.tick(COMBO_TIME + 0.1); assert.equal(p.combo, 0);
  m.claim('a', ids[9], 2); assert.equal(p.combo, 1); m.claim('a', ids[10], -1); assert.equal(p.combo, 0);
});

test('fever doubles points and ends', () => {
  const { m, ev, first } = setup(); const p = m.players.get('a'); p.fever = 33.5;
  m.claim('a', first('bh').id, 2); assert.ok(p.feverLeft > 0);
  const s = p.score; m.claim('a', first('bh').id, 2); assert.equal(p.score - s, 20);
  for (let i = 0; i < FEVER_TIME * 10 + 2; i++) m.tick(0.1);
  assert.ok(ev.some((e) => e.t === 'fever' && e.on === 0));
});

test('team: clearing a face adds time and brings the next patient', () => {
  const { m, ev } = setup('team'); const t = m.left, old = m.face.p.id;
  for (const id of [...m.bl.keys()]) m.claim('a', id, 2);
  assert.ok(ev.some((e) => e.t === 'clear')); assert.ok(m.left > t); assert.notEqual(m.face.p.id, old);
  const left = m.left; m.tick(1); assert.equal(m.left, left, 'clock is stopped between patients');
  m.tick(2); assert.equal(ev.at(-1).t, 'wave'); assert.ok(m.bl.size > 10);
});

test('a round always ends and never exceeds the blemish limit', () => {
  const { m, ev } = setup('duel');
  const bots = ['a', 'b'].map((id, i) => new Bot(id, m, 0.9, makeRng(i + 1)));
  for (let i = 0; i < 6000 && !m.over; i++) { m.tick(1 / 30); bots.forEach((b) => b.tick(1 / 30)); assert.ok(m.bl.size <= MAX_BLEMISHES); }
  assert.ok(m.over); const end = ev.at(-1); assert.equal(end.t, 'end');
  assert.ok(end.players[0].score >= end.players[1].score); assert.ok(end.players[1].score > 0);
});
