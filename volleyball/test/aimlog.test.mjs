import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['const', 'geometry', 'flight', 'lens', 'track', 'plays', 'aim', 'aimlog']) require(`../js/core/${f}.js`);
const { VB } = globalThis;
const { aim: A, aimlog: L } = VB;
const IN = 0.0254;
const dice = (q) => () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
const bell = (r) => () => (r() + r() + r() + r() + r() + r() - 3) * 1.414;
const T = { left: { x: 1, d: 1, h: 2.74, w: 0.9, l: 0.6, near: 0.3, sec: null, peak: null }, right: { x: 8, d: 1, h: 2.74, w: 0.9, l: 0.6, near: 0.3, sec: null, peak: null }, mid: { x: 4.4, d: 0.9, h: 2.74, w: 0.9, l: 0.6, near: 0.3, sec: null, peak: null } };
// A row out of nothing but a call.
const row = (call, i, o = {}) => ({ clip: { id: 'c', at: 1e12, ...(o.clip || {}) }, set: { id: 's' + i, t0: i * 4 }, r: null, T: T.left, call, t: i * 4 + 1, type: 'Go', num: '8', check: false, ...o, ...(o.clip ? { clip: { id: 'c', at: 1e12, ...o.clip } } : {}) });
const list = (s, o) => [...s].map((c, i) => row({ m: 'make', c: 'close', x: 'miss' }[c], i, o));
const calls = (rs) => rs.map((r) => r.call[1]).join(''); // make a, close l, miss i

/* A set flown for real: let go at a spot and a height, to its target in sec seconds, seen by a camera that is sure to sx, sd and starts late. */
function flown({ from, to, sec, late = 0, sx = 0.02, sd = 0.02, noise = [0, 0], at = 0 }) {
  const g = 9.81;
  const v = [0, 1, 2].map((j) => (to[j] - from[j]) / sec + (j === 2 ? (g * sec) / 2 : 0));
  const p = [];
  for (let t = late; t < sec + 0.4; t += 0.06) p.push([at + t, from[0] + v[0] * t + noise[0], from[1] + v[1] * t + noise[1], from[2] + v[2] * t - (g / 2) * t * t, sx, sd, 0.01]);
  return { id: 'x' + at, t0: at + late, t1: at + sec, p, sp: Math.hypot(...v), joined: true };
}
function drill({ n = 30, seed = 5, kinds = ['left', 'right', 'mid'], hands = 2.05, tell = {}, sx = 0.02, sd = 0.02, tired = 0, clip = 'c', mess = 0.12 }) {
  const g = bell(dice(seed));
  return Array.from({ length: n }, (_, i) => {
    const type = kinds[i % kinds.length];
    const k = tired * (i / n);
    const spot = [5.8 + g() * mess + ((tell[type] || [])[0] || 0), 1 + g() * mess + ((tell[type] || [])[1] || 0), hands + g() * 0.03];
    const sec = { left: 0.95, right: 1.1, mid: 0.55 }[type] * (1 - 0.1 * k);
    const toward = T[type].x > 5.8 ? -1 : 1;
    const set = flown({ from: spot, to: [T[type].x + g() * 0.15 + toward * 0.35 * k, T[type].d + g() * 0.12, 2.6], sec, late: 0.02 + 0.02 * Math.abs(g()), sx, sd, noise: [g() * sx, g() * sd], at: i * 4 });
    const r = A.read(set, T[type]);
    return { clip: { id: clip, at: 1e12 }, set, r, T: T[type], call: r.call, t: r.t, type, num: '8', check: false };
  });
}

test('a clock runs from the first ball, and a late one starts nothing', () => {
  const times = [10, 14, 39, 39.9, 41, 43, 45.5, 60, 76];
  const c = A.clocks(times, times.map(() => null), ['8', '4'], 30);
  assert.deepEqual(c.map((x) => x.num), ['8', '8', '8', '8', '8', '8', '4', '4', '4']);
  assert.deepEqual(c.map((x) => x.late), [false, false, false, false, true, true, false, false, true]);
  assert.deepEqual(c.map((x) => x.from), [10, 10, 10, 10, 10, 10, 45.5, 45.5, 45.5]);
  const said = A.clocks([0, 5, 10, 12], [null, null, '4', null], ['8', '4'], 60);
  assert.deepEqual(said.map((x) => [x.num, x.from]), [['8', 0], ['8', 0], ['4', 10], ['4', 10]], 'the coach sends the next one in early');
  assert.equal(A.clocks([0, 70], [null, null], [], 60)[1].num, '', 'nobody has a name');
});

test('beat the clock: makes before the buzzer, and the best is the one with the most', () => {
  const g = { kind: 'clock', n: 30 };
  const rows = list('mmxmmmcm').map((r, i) => ({ ...r, set: { id: i, t0: i * 6 }, t: i * 6 + 1 }));
  const c = A.clocks(rows.map((r) => r.set.t0), rows.map(() => null), ['8', '4'], 30);
  rows.forEach((r, i) => { r.clock = c[i]; r.num = c[i].num; });
  const { rounds, at } = A.play(rows, g);
  assert.deepEqual(rounds.map((o) => [o.num, o.make, o.n, o.done]), [['8', 5, 6, true], ['4', 1, 2, false]]);
  assert.equal(rounds[0].t1, 30);
  assert.equal(at[5].round, rounds[0], 'let go right on the buzzer');
  assert.equal(A.play(rows, g, undefined, { now: 90 }).rounds[1].done, true, 'the time ran out with no ball in the air');
  assert.equal(A.better(g, rounds[0], rounds[1]), true);
  const late = rows.map((r) => ({ ...r, clock: { ...r.clock, late: true } }));
  assert.deepEqual(A.play(late, g).rounds, []);
});

test('head to head: the same number of balls, and a tie goes on a ball at a time', () => {
  const w = (a, b, n) => A.duel([a, b].map((s) => [...s].map((c) => ({ m: 'make', x: 'miss' }[c]))), n);
  assert.equal(w('mmm', 'mmx', 3), 0);
  assert.equal(w('mmm', 'mm', 3), -1, 'not before both have had theirs');
  assert.equal(w('mmx', 'xmm', 3), -1, 'level');
  assert.equal(w('mmxm', 'xmmm', 3), -1, 'and still level');
  assert.equal(w('mmxmx', 'xmmmm', 3), 1);
  assert.equal(w('mmmm', 'mmmx', 3), 0);
  assert.equal(w('mmxxm', 'xmxmm', 4), -1);
  assert.equal(A.duel([['make'], ['make'], ['miss'], ], 1), -1);
  assert.equal(A.duel([['make', 'miss'], ['make', 'make'], ['miss', 'make']], 1), 1, 'one who was out of it does not come back in');
  assert.equal(A.duel([['make', 'make']], 1), -1, 'nobody wins alone');
});

test('a head to head goes on to the next match by itself', () => {
  const rows = list('mxmmxmmm').map((r, i) => ({ ...r, num: i % 2 ? '4' : '8' }));
  const { rounds, at } = A.play(rows, { kind: 'duel', n: 2 }, undefined, { order: ['8', '4'] });
  const m = [...new Set(rounds.map((o) => o.match))];
  assert.equal(m.length, 2);
  assert.deepEqual(m.map((x) => x.win), ['8', '4'], '2 to 1 each time');
  assert.deepEqual(m[1].sides.map((o) => o.make), [1, 2]);
  assert.deepEqual(at.map((x) => x.ends), [false, false, false, true, false, false, false, true]);
  // Five balls at a time: what one of them set beyond the last ball of the other is not in the score.
  const turns = list('mmmmmxmm').map((r, i) => ({ ...r, num: i < 5 ? '8' : '4' }));
  const five = A.play(turns, { kind: 'duel', n: 1 }, undefined, { order: ['8', '4'] }).rounds[0].match;
  assert.deepEqual([five.win, ...five.sides.map((o) => [o.make, o.n].join('/'))], ['8', '1/1', '0/1']);
  const odd = A.play([{ ...rows[0], num: '11' }, ...rows], { kind: 'duel', n: 2 }, undefined, { order: ['8', '4'] });
  assert.equal(odd.at[0].round, null, 'a ball by somebody who is not in it');
});

test('a live count keeps the time that was cut out of its film', () => {
  assert.deepEqual(A.moments([{ t0: 1 }, { t0: 5 }]), [1, 5]);
  assert.deepEqual(A.moments([{ t0: 1, real: 11 }, { t0: 4, real: 30 }, { t0: 5 }]), [11, 30, 31]);
  assert.deepEqual(A.moments([{ t0: 0.5 }, { t0: 1, real: 11 }]), [10.5, 11]);
  const was = { id: 'a', t0: 4, t1: 5, p: [[4, 1, 1, 2, 0, 0]], real: 30, call: 'miss' };
  const [got] = A.carry([{ id: 'b', t0: 4.1, t1: 5, p: [[4.1, 1, 1, 2, 0, 0]] }], [was]);
  assert.deepEqual([got.id, got.call, got.real], ['a', 'miss', 30.1], 'and still has it when the film is read again');
});

test('the limits of a challenge', () => {
  assert.ok(A.okGame({ kind: 'clock', n: 600 }) && !A.okGame({ kind: 'clock', n: 5 }) && !A.okGame({ kind: 'clock', n: 601 }));
  assert.ok(A.okGame({ kind: 'duel', n: 10 }) && !A.okGame({ kind: 'duel', n: 0 }) && !A.okGame({ kind: 'first', n: 101 }));
  assert.ok(A.okPlan({ 8: [{ type: 'Go', n: 10, goal: 6 }] }) && !A.okPlan({ 8: [{ type: 'Go', n: 0, goal: 6 }] }) && !A.okPlan({ 8: 'x' }));
});

test('a difference is taken between things that are alike', () => {
  // Every b is 1 more, but there are more of the low kind among them.
  const c = L.contrast([[[1, 1.1, 0.9], [2, 2.1, 1.9, 2, 2]], [[11, 11.1, 10.9, 11], [12]]]);
  assert.ok(Math.abs(c.by - 1) < 1e-9);
  assert.equal(L.contrast([[[1], []]]), null);
  assert.equal(L.contrast([[[1], [2]]]), null, 'two numbers say nothing');
});

test('one setter on one day is a session, whatever number of clips it was', () => {
  const rows = [...list('mm', { clip: { id: 'b', at: 1e12 + 6e5 } }), ...list('xx', { clip: { id: 'a', at: 1e12 } }), ...list('m', { num: '4' }), ...list('c', { clip: { id: 'z', at: 1e12 + 3 * 864e5 } })];
  const s = L.sessions(rows);
  assert.deepEqual(s.map((x) => [x.num, calls(x.rows)]).sort(), [['4', 'a'], ['8', 'iiaa'], ['8', 'l']]);
});

test('the first 20 against the last 20', () => {
  assert.equal(L.ends(list('m'.repeat(19))), null);
  assert.deepEqual([20, 31, 40, 90].map((n) => L.ends(list('m'.repeat(n))).k), [10, 15, 20, 20]);
  const e = L.ends(list('m'.repeat(20) + 'c'.repeat(5) + 'x'.repeat(20)));
  assert.deepEqual([calls(e.first), calls(e.last)], ['a'.repeat(20), 'i'.repeat(20)]);
});

test('a setter who fades is told from one who does not', () => {
  const tired = L.fade(L.sessions(drill({ n: 60, tired: 1, seed: 11 })));
  assert.ok(tired.changes.peak.real && tired.changes.peak.by < -0.1, 'lower arcs');
  assert.ok(tired.changes.reach.real && tired.changes.reach.by < -0.15, 'and short of the target');
  let wrong = 0;
  for (let seed = 1; seed <= 100; seed++) for (const c of Object.values(L.fade(L.sessions(drill({ n: 40, seed: seed * 31 }))).changes)) if (c && c.real) wrong++;
  assert.ok(wrong <= 12, `of 500 changes in setters who do not tire ${wrong} were called real`);
  // More high sets at the start is not a setter who fades.
  const [a, b] = [drill({ n: 30, kinds: ['right', 'right', 'left'], seed: 3 }), drill({ n: 30, kinds: ['mid', 'mid', 'left', 'right'], seed: 4 })];
  const mixed = L.fade(L.sessions([...a, ...b.map((r) => ({ ...r, t: r.t + 1000 }))]));
  assert.ok(!mixed.changes.peak.real, 'another mix of sets is not a change');
  assert.ok(L.luck(20, 0.6) === 8 && L.luck(200, 0.6) < 30);
});

test('where the path goes through the height of the hands does not depend on when it was first seen', () => {
  const at = (late) => L.through(flown({ from: [5.8, 1, 2], to: [0.6, 1, 2.6], sec: 0.85, late }).p, 2.15);
  const [a, b] = [at(0), at(0.05)];
  assert.ok(Math.abs(a.x - b.x) < 1.5 * IN && Math.abs(a.d - b.d) < 0.5 * IN, `${(a.x - b.x) / IN} in`);
  assert.equal(L.through(flown({ from: [5.8, 1, 3.4], to: [0.6, 1, 2.6], sec: 0.85 }).p, 1.8), null, 'too far back to say');
});

test('a set let go nearer the net than the others is a tell, and the others are not', () => {
  const beside = { sx: 0.2, sd: 0.02 };
  const { axes } = L.release(drill({ n: 45, tell: { mid: [0, -0.25] }, ...beside }));
  assert.equal(axes.x, null, 'a camera beside the net is not asked about along the net');
  assert.deepEqual(axes.d.tells.map((t) => t.type), ['mid']);
  assert.ok(Math.abs(axes.d.tells[0].by + 0.25) < 0.08);
  assert.deepEqual([...axes.d.tells[0].vs].sort(), ['left', 'right']);
  const none = L.release(drill({ n: 45, seed: 9, ...beside })).axes.d;
  assert.deepEqual(none.tells, []);
  assert.ok(none.see > 0.09 && none.see < 0.25);
  // Four sets of a kind are too few to say anything about.
  assert.equal(L.release(drill({ n: 12, tell: { mid: [0, -0.5] }, ...beside })).axes.d.tells.length, 0);
});

test('setters who give nothing away are left alone, along the net too', () => {
  let [wrong, found] = [0, 0];
  for (let seed = 1; seed <= 100; seed++) {
    const both = L.release(drill({ n: 30, seed: seed * 17, hands: 1.95 + (seed % 7) * 0.12 })).axes;
    wrong += both.x.tells.length + both.d.tells.length;
    found += L.release(drill({ n: 30, seed: seed * 17, tell: { right: [0, 0.3] } })).axes.d.tells.some((t) => t.type === 'right') ? 1 : 0;
  }
  assert.ok(wrong <= 4, `${wrong} tells in 100 setters who have none`);
  assert.ok(found >= 85, `a foot off the net was found in ${found} of 100`);
});

test('another day with another passer is not a tell', () => {
  const a = drill({ n: 20, kinds: ['left'], clip: 'a', seed: 2 });
  const b = drill({ n: 20, kinds: ['mid'], clip: 'b', seed: 3, tell: { mid: [0, 0.6] } });
  assert.deepEqual(L.release([...a, ...b]).axes.d.tells, [], 'never both in one clip');
});

test('records: the longest run, the best 20, the best session, and who beat the clock', () => {
  const day = 864e5;
  const rows = [...list('mmmcmmmmmx', { clip: { id: 'a', at: 1e12 } }), ...list('mmmmmmmm', { clip: { id: 'b', at: 1e12 + day } }), ...list('m'.repeat(15) + 'xxxxxx' + 'm'.repeat(3), { clip: { id: 'c', at: 1e12 + 2 * day }, num: '4' })];
  const o = { num: '8', done: true, make: 7, n: 9 };
  const games = [{ g: { kind: 'clock', n: 60 }, o: { ...o, make: 5 } }, { g: { kind: 'clock', n: 60 }, o }, { g: { kind: 'clock', n: 60 }, o: { ...o, make: 9, done: false } }, { g: { kind: 'duel', n: 5 }, o: { ...o, match: { win: '8' } } }, { g: { kind: 'duel', n: 5 }, o: { ...o, match: { win: '4' } } }];
  const [four, eight] = L.records(rows, games);
  assert.deepEqual([four.num, four.streak.value, four.twenty.value, four.most.value, four.most.of], ['4', 15, 15, 18, 24]);
  assert.deepEqual([eight.streak.value, eight.streak.rows.length, eight.streak.at], [8, 8, 1e12 + day], 'a run does not go on from one day to the next');
  assert.equal(eight.twenty, null);
  assert.deepEqual([eight.share.value, eight.share.of], [0.8, 10], 'eight sets are too few for a share');
  assert.equal(eight.games.get('clock/60').o.make, 7);
  assert.deepEqual([eight.wins, eight.played], [1, 2]);
});

test('the next drill: the weakest sets get the most balls and a goal one step up', () => {
  const of = (type, s) => list(s, { type });
  const rows = [...of('Go', 'mxxmxxmxxx'.repeat(2)), ...of('1', 'mmxmxmmxmx'), ...of('5', 'm'.repeat(10)), ...of('4', 'mx')];
  const d = L.next(rows, 30);
  assert.deepEqual(d.blocks.map((b) => b.type), ['Go', '1'], 'the weakest first, and not the one they always make');
  assert.equal(d.blocks.reduce((n, b) => n + b.n, 0), 30);
  assert.ok(d.blocks.every((b) => b.n % 5 === 0 && b.goal > b.p * b.n && b.goal <= b.n));
  assert.ok(d.blocks[0].n > d.blocks[1].n);
  assert.deepEqual(d.few, [{ type: '4', n: 2 }]);
  assert.deepEqual(L.next(list('mx')).blocks, []);
  assert.deepEqual(L.next(of('5', 'm'.repeat(20)), 20).blocks.map((b) => [b.n, b.goal]), [[20, 19]], 'only one kind of set, and all of it good');
  for (const balls of [20, 30, 40, 50]) assert.equal(L.next([...of('a', 'mxmxmx'), ...of('b', 'mxmxmx'), ...of('c', 'mxmxxx')], balls).blocks.reduce((n, b) => n + b.n, 0), balls);
});

test('how far a drill has come', () => {
  const rows = [...list('mmx', { type: 'Go' }), ...list('mm', { type: '1' }), ...list('mmmm', { type: 'Go' })];
  const { list: l, now } = L.progress(rows, [{ type: 'Go', n: 5, goal: 4 }, { type: '1', n: 5, goal: 3 }]);
  assert.deepEqual(l.map((b) => [b.had, b.made, b.met, b.over]), [[5, 4, true, true], [2, 2, false, false]]);
  assert.equal(now.type, '1');
});
