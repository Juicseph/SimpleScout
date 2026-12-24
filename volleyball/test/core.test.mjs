// Run with: node --test volleyball/test/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['const', 'geometry', 'rally', 'stats']) require(`../js/core/${f}.js`);
const { geo, rally, stats } = globalThis.VB;

const match = { id: 'm', teamA: 'A', teamB: 'B', bestOf: 5, videos: [] };
let n = 0;
const attack = (o) => ({ id: 'a' + ++n, matchId: 'm', fileIx: 0, t: n, team: 'A', set: 1, scoreA: 0, scoreB: 0, rot: 1, pass: 3, num: '7', type: 'Go', shot: 'line', result: 'dug', path: [[0, -4], [1, -1]], land: [1, 7], ...o });
const rows = (list) => list.map((o) => stats.enrich(attack(o), match, globalThis.VB.DEFAULT_SET_TYPES));

test('efficiency counts blocks as errors and ignores attacks without a result', () => {
  const s = stats.summary(rows([{ result: 'kill' }, { result: 'kill' }, { result: 'kill' }, { result: 'error' }, { result: 'blocked' }, { result: 'dug' }, { result: 'dug' }, { result: 'dug' }, { result: null }]));
  assert.equal(s.ta, 8);
  assert.equal(s.killPct, 3 / 8);
  assert.equal(s.eff, 1 / 8);
  assert.equal(stats.eff(s.eff), '.125');
  assert.equal(stats.eff(-0.25), '−.250');
  assert.equal(stats.eff(1), '1.000');
  assert.equal(stats.eff(null), '–');
});

test('zones are numbered from the defenders side', () => {
  // Attacker hitting from the left: straight ahead and deep is the defense's zone 1.
  assert.equal(geo.landingZone([1, 8]), 1);
  assert.equal(geo.landingZone([8, 8]), 5);
  assert.equal(geo.landingZone([4.5, 8]), 6);
  assert.equal(geo.landingZone([1, 1]), 2);
  assert.equal(geo.landingZone([8, 1]), 4);
  assert.equal(geo.landingZone([1, 4]), 9);
  assert.equal(geo.landingZone([1, 4], 6), 1);
  assert.equal(geo.landingZone([1, 2.9], 6), 2);
  assert.equal(geo.landingZone([9.2, 5]), 'out');
  assert.equal(geo.landingZone([4, 9.4]), 'out');
  assert.equal(geo.landingZone([4, -1]), 'net');
  assert.equal(geo.landingZone([9, 9]), 5);
});

test('screen and court coordinates round-trip for every camera side', () => {
  for (const dir of ['up', 'down', 'left', 'right']) {
    const p = [2.25, -3.5];
    assert.deepEqual(geo.fromScreen(dir, geo.toScreen(dir, p)), p, dir);
  }
  // Far team on end line film: their left is the right of the screen.
  assert.ok(geo.toScreen('down', [0, -1])[0] > geo.toScreen('down', [9, -1])[0]);
  // Team on the left attacking right: their left is the top of the screen.
  assert.ok(geo.toScreen('right', [0, -1])[1] < geo.toScreen('right', [9, -1])[1]);
});

test('side-outs rotate the team that wins the serve, and only them', () => {
  let c = { ...rally.freshCtx('end'), serve: 'B', rotA: 1, rotB: 4 };
  c = rally.point(c, 'A');
  assert.deepEqual([c.a, c.rotA, c.rotB, c.serve], [1, 6, 4, 'A']);
  c = rally.point(c, 'A');
  assert.deepEqual([c.a, c.rotA, c.rotB, c.serve], [2, 6, 4, 'A']);
  c = rally.point(c, 'B');
  assert.deepEqual([c.b, c.rotA, c.rotB, c.serve], [1, 6, 3, 'B']);
  // Six side-outs bring the setter back to where they started.
  let r = 1;
  for (let i = 0; i < 6; i++) r = rally.NEXT_ROT[r];
  assert.equal(r, 1);
});

test('the score follows each result', () => {
  const c = { ...rally.freshCtx('end'), serve: 'B', team: 'A' };
  assert.equal(rally.afterAttack(c, { team: 'A', result: 'kill' }, 'both').a, 1);
  assert.equal(rally.afterAttack(c, { team: 'A', result: 'blocked' }, 'both').b, 1);
  const dug = rally.afterAttack(c, { team: 'A', result: 'dug' }, 'both');
  assert.deepEqual([dug.a, dug.b, dug.team], [0, 0, 'B']);
  assert.equal(rally.afterAttack(c, { team: 'A', result: 'dug' }, 'A').team, 'A');
});

test('teams switch sides between sets', () => {
  const c = rally.freshCtx('end');
  assert.equal(rally.sideOf(c, 'A'), 'near');
  assert.equal(rally.sideOf(rally.nextSet(c), 'A'), 'far');
  assert.equal(rally.sideOf(rally.freshCtx('side'), 'B'), 'right');
});

test('late in a deciding set starts at 10', () => {
  const [a, b, c] = rows([{ set: 5, scoreA: 10, scoreB: 7 }, { set: 1, scoreA: 10, scoreB: 7 }, { set: 1, scoreA: 14, scoreB: 20 }]);
  assert.deepEqual([a.stage, b.stage, c.stage], ['late', 'middle', 'late']);
  assert.equal(c.margin, -6);
});

test('a planted habit is found, and an even split is not', () => {
  const list = [];
  for (let i = 0; i < 20; i++) list.push({ type: 'Go', shot: i < 16 ? 'line' : 'cross' });
  for (let i = 0; i < 20; i++) list.push({ type: '4', shot: i < 4 ? 'line' : 'cross' });
  for (let i = 0; i < 20; i++) list.push({ num: '9', type: '1', shot: i % 2 ? 'line' : 'cross' });
  const t = stats.attackerTells(rows(list), '7', '#7');
  const go = t.find((x) => x.condId === 'type:Go');
  assert.deepEqual([go.outcome, go.k, go.n, go.base], ['hits line', 16, 20, 0.2]);
  assert.equal(stats.attackerTells(rows(list), '9', '#9').length, 0);
});

test('going back to an attacker looks at the next swing in the same set', () => {
  const g = stats.goBack(rows([{ num: '7', result: 'kill' }, { num: '7', result: 'dug' }, { num: '9', result: 'error' }, { num: '9', set: 2, result: 'kill' }]));
  assert.deepEqual(g.kill.map((x) => x.same), [true]);
  assert.deepEqual(g.dug.map((x) => x.same), [false]);
  assert.equal(g.miss.length, 0);
});

test('a freehand run keeps its ends and drops the wobble', () => {
  const drag = Array.from({ length: 60 }, (_, i) => [i / 20 + Math.sin(i) * 0.03, -4 + i / 20]);
  const s = geo.simplify(drag);
  assert.ok(s.length <= 4);
  assert.deepEqual([s[0], s.at(-1)], [drag[0], drag.at(-1)]);
  const mean = geo.meanPath([[[0, 0], [2, 0]], [[0, 2], [2, 2]]], 3);
  assert.deepEqual(mean, [[0, 1], [1, 1], [2, 1]]);
});
