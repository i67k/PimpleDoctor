import test from 'node:test';
import assert from 'node:assert/strict';
import { Match, Bot, judge, multOf, COMBO_TIME, FEVER_TIME, TYPES, MAX_BLEMISHES, TOOLS, toolFor, canTreat, Q, STEAM_TIME } from '../js/sim.js';
import { findSpot } from '../js/face.js';
import { PATIENTS } from '../js/patients.js';
import { makeRng } from '../js/util.js';

const patients = PATIENTS.slice(0, 3).map((p) => p.id);
function setup(mode = 'duel', extra = {}) {
  const ev = [];
  const m = new Match({ mode, seed: 7, patients, ...extra }, (e) => ev.push(e));
  m.addPlayer('a'); m.addPlayer('b'); m.start();
  return { m, ev, first: (type) => [...m.bl.values()].find((b) => b.type === type) };
}

test('timing of a squeeze: nothing is lost early, it always comes out in the end', () => {
  assert.equal(judge(0.2), 0); assert.equal(judge(0.55), 0); assert.equal(judge(0.8), Q.PERFECT);
  assert.equal(judge(0.95), Q.OK); assert.equal(judge(1), Q.BLEED);
});

test('fingers burst a closed white pimple, but not a closed cyst', () => {
  const { m, first } = setup('zen'), p = first('pim'), c = first('cyst');
  assert.ok(canTreat('hand', p)); assert.equal(m.claim('a', p.id, Q.PERFECT), false); assert.equal(m.claim('a', p.id, Q.OK), true); assert.ok(!m.bl.has(p.id)); assert.equal(m.players.get('a').score, TYPES.pim.ok);
  if (c) { assert.ok(!canTreat('hand', c)); assert.equal(m.claim('a', c.id, Q.OK), false); }
});

test('every patient has room for a full wave', () => {
  for (const p of PATIENTS) {
    const rng = makeRng(3), taken = [];
    for (let i = 0; i < 140; i++) {
      const r = i < 12 ? TYPES.pim.r : TYPES.bh.r, q = findSpot(p.id, rng, r, taken);
      assert.ok(q, `${p.id} ran out of space at ${i}`);
      assert.ok(q[2] > 0.1 && Math.abs(q[0]) < 1, 'on the front of the face');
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
  for (const q of [99, NaN, undefined, '2', 0, 3, 4, 5, 6, 8]) assert.equal(m.claim('a', id, q), false);
  assert.equal(m.claim('ghost', id, 2), false); assert.equal(m.claim('a', 'x', 2), false);
  assert.equal(m.players.get('a').score, 0);
});

test('combo grows, expires and breaks on ouch', () => {
  const { m } = setup(); const ids = [...m.bl.values()].filter((b) => b.type === 'bh').map((b) => b.id);
  for (let i = 0; i < 9; i++) m.claim('a', ids[i], 2);
  const p = m.players.get('a'); assert.equal(p.combo, 9); assert.equal(multOf(9), 2); assert.equal(p.score, (7 + 2 * 2) * TYPES.bh.pts);
  m.tick(COMBO_TIME + 0.1); assert.equal(p.combo, 0);
  m.claim('a', ids[9], 2); assert.equal(p.combo, 1); m.claim('a', ids[10], -1); assert.equal(p.combo, 0);
});

test('fever doubles points and ends', () => {
  const { m, ev, first } = setup(); const p = m.players.get('a'); p.fever = 39.8;
  m.claim('a', first('bh').id, 2); assert.ok(p.feverLeft > 0);
  const s = p.score; m.claim('a', first('bh').id, 2); assert.equal(p.score - s, 2 * TYPES.bh.pts);
  for (let i = 0; i < FEVER_TIME * 10 + 2; i++) m.tick(0.1);
  assert.ok(ev.some((e) => e.t === 'fever' && e.on === 0));
});

test('team: clearing a face adds time and brings the next patient', () => {
  const { m, ev } = setup('team'); const t = m.left, old = m.face;
  for (const b of [...m.bl.values()]) { if (TYPES[b.type].open) m.claim('a', b.id, Q.OPEN); while (m.bl.has(b.id)) assert.ok(m.claim('a', b.id, 2)); }
  assert.ok(ev.some((e) => e.t === 'clear')); assert.ok(m.left > t); assert.notEqual(m.face, old);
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

test('a cyst has to be lanced before it can be emptied', () => {
  const { m, ev, first } = setup(); const c = first('cyst'), p = m.players.get('a');
  assert.equal(toolFor(c), 'pin'); assert.ok(!canTreat('vac', c)); assert.equal(m.claim('a', c.id, 2), false); assert.equal(p.score, 0);
  assert.equal(m.claim('a', c.id, Q.OPEN), true); assert.equal(p.score, TYPES.cyst.open); assert.equal(ev.at(-1).hp, TYPES.cyst.hp);
  assert.equal(m.claim('b', c.id, Q.OPEN), false, 'only once'); assert.ok(canTreat('vac', c) && canTreat('loop', c) && !canTreat('pin', c));
  assert.equal(m.snapshot().bl.find((b) => b[0] === c.id)[7], 1, 'late joiners see it open');
  for (let i = 0; i < 2; i++) assert.equal(m.claim('b', c.id, 2), true);
  assert.equal(c.open, 2, 'the sac is left'); assert.equal(toolFor(c), 'twz'); assert.ok(!canTreat('loop', c)); assert.equal(m.claim('b', c.id, 1), false); assert.equal(m.claim('b', c.id, 2), true);
  assert.ok(!m.bl.has(c.id)); assert.ok(m.players.get('b').score >= TYPES.cyst.kill);
});

test('squeezing a whitehead without pricking it still empties it, but it bleeds and hurts', () => {
  const { m, first } = setup(); const b = first('pim'), p = m.players.get('a');
  assert.equal(m.claim('a', b.id, Q.PERFECT), false); assert.equal(m.claim('a', b.id, Q.BLEED), true);
  assert.ok(!m.bl.has(b.id)); assert.ok(p.pain > 0.1); assert.ok(p.score > 0);
});

test('the wrong tool costs points and patience; steam makes it hurt less', () => {
  const { m, ev } = setup(); const p = m.players.get('a'); p.score = 500;
  m.claim('a', 0, Q.OUCH); assert.equal(p.score, 490); const once = p.pain;
  assert.ok(m.claim('b', 0, Q.STEAM)); m.claim('b', 0, Q.OUCH); assert.ok(m.players.get('b').pain < once); assert.equal(m.claim('b', 0, Q.STEAM), false, 'not again right away');
  for (let i = 0; i < 4; i++) m.claim('a', 0, Q.OUCH);
  assert.ok(ev.some((e) => e.t === 'flinch' && e.by === 'a')); const id = [...m.bl.values()].find((b) => b.type === 'bh').id;
  assert.equal(m.claim('a', id, 2), false, 'the patient needs a break'); m.tick(3.5); assert.equal(m.claim('a', id, 2), true);
  assert.ok(STEAM_TIME > 10);
});

test('aftercare: wipe first, then cream, each once', () => {
  const { m, first } = setup(); const id = first('bh').id; m.claim('a', id, 2); const p = m.players.get('a'), s = p.score;
  assert.equal(m.claim('a', id, Q.CREAM), false); assert.equal(m.claim('a', id, Q.WIPE), true); assert.equal(m.claim('a', id, Q.WIPE), false);
  assert.equal(m.claim('a', id, Q.CREAM), true); assert.equal(m.claim('a', id, Q.CREAM), false); assert.equal(p.score, s + 20);
});

test('every wave brings all kinds of blemishes and every tool has work', () => {
  for (const level of [0, 5, 11]) {
    const { m } = setup('career', { level }); const types = new Set([...m.bl.values()].map((b) => b.type));
    for (const t of ['bh', 'pim', 'mil', 'hair', 'big', 'cyst']) assert.ok(types.has(t), `${t} at level ${level}`);
    assert.deepEqual([...new Set([...m.bl.values()].map(toolFor))].sort(), ['loop', 'pin', 'twz']);
    for (const b of m.bl.values()) assert.ok(TOOLS.includes(toolFor(b)));
  }
});

test('when everything is out there is time for aftercare, then the next wave comes', () => {
  const { m, ev } = setup('career'); const pop = () => { for (const b of [...m.bl.values()]) { if (TYPES[b.type].open) m.claim('a', b.id, Q.OPEN); while (m.bl.has(b.id)) m.claim('a', b.id, 2); } };
  pop(); assert.equal(ev.at(-1).t, 'aftercare'); const left = m.left; m.tick(1); assert.equal(m.left, left, 'the clock waits');
  for (const id of [...m.mess.keys()]) { m.claim('a', id, Q.WIPE); m.claim('a', id, Q.CREAM); }
  assert.equal(ev.at(-1).t, 'clear', 'done as soon as every spot is soothed'); m.tick(2); assert.equal(ev.at(-1).t, 'wave');
  pop(); for (let i = 0; i < 50; i++) m.tick(0.1); assert.equal(ev.filter((e) => e.t === 'clear').length, 2, 'goes on by itself if nobody bothers');
});

test('a full anger bar ends a solo round after a good cry', () => {
  const { m, ev } = setup('career'); const id = [...m.bl.values()].find((b) => b.type === 'bh').id;
  for (let i = 0; i < 5; i++) m.claim('a', id, Q.OUCH);
  assert.ok(ev.some((e) => e.t === 'ko' && e.by === 'a')); assert.equal(m.claim('a', id, 2), false); assert.ok(!m.over);
  for (let i = 0; i < 300 && !m.over; i++) m.tick(1 / 30);
  assert.ok(m.over); assert.equal(ev.at(-1).t, 'end'); assert.equal(ev.at(-1).ko, true);
});
