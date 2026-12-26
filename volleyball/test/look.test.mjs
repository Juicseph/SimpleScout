// How the numbers are drawn: route maps as bands, everyone on one line, and the ramp of a hit chart. Run with: node --test volleyball/test/look.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['const', 'geometry', 'rally', 'stats', 'importer', 'statfiles', 'touches', 'points', 'tone', 'season', 'league', 'bands', 'finder']) require(`../js/core/${f}.js`);
const { make } = require('./library.cjs');
const { bands: B, geo, tone, league: L, finder: F } = globalThis.VB;

const swing = (x, land, result = 'dug') => ({ a: { contact: [x, -0.6], land, result } });
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test('every swing is in exactly one place on the map', () => {
  const { backup } = make({ teams: many(6, (i) => `Team ${i}`), matches: 40, seed: 9 });
  const side = new Map(backup.matches.map((m) => [m.id, m]));
  const teamOf = (a) => side.get(a.matchId)[a.team === 'A' ? 'teamA' : 'teamB'];
  for (const [t, num] of [['lib-t0', '7'], ['lib-t1', '12'], ['lib-t2', '15']]) {
    const rows = backup.attacks.filter((a) => teamOf(a) === t && a.num === num).map((a) => ({ a }));
    assert.ok(rows.length > 60, `${num} has ${rows.length} swings`);
    const m = B.bundle(rows);
    const all = [...m.bands.flatMap((b) => b.rows), ...m.singles, ...m.misses, ...m.off];
    assert.equal(all.length, rows.length);
    assert.equal(new Set(all).size, rows.length);
    assert.ok(m.bands.length >= 2 && m.bands.length < rows.length / 5, `${m.bands.length} bands for ${rows.length} swings`);
    assert.ok(m.misses.every((r) => ['error', 'blocked'].includes(r.a.result)));
    assert.ok(m.bands.every((b) => b.n === b.rows.length && b.k === b.rows.filter((r) => r.a.result === 'kill').length));
    assert.ok(m.bands.every((b, i) => !i || m.bands[i - 1].n >= b.n), 'most swings first');
  }
});

test('a band is the swings from one part of the net toward one zone', () => {
  const [line, cross] = [[1, 7.5], [7.5, 7]];
  const m = B.bundle([...many(10, (i) => swing(0.6 + i * 0.02, line, i < 4 ? 'kill' : 'dug')), ...many(6, () => swing(0.7, cross, 'kill')), swing(0.7, [4.5, 1]), swing(0.7, [9.6, 8], 'error')]);
  assert.deepEqual(m.bands.map((b) => [b.n, b.k, b.from, b.zone]), [[10, 4, geo.contactLane([0.6, -0.6]), geo.landingZone(line)], [6, 6, geo.contactLane([0.7, -0.6]), geo.landingZone(cross)]]);
  assert.deepEqual([m.singles.length, m.misses.length, m.off.length], [1, 1, 0]);
  assert.ok(Math.abs(m.bands[0].a[0] - 0.69) < 1e-9, 'it starts where they start on average');
  assert.match(B.say(m.bands[0]), /^From the (left|right) toward zone \d$/);
});

test('a hitter with a few swings keeps single lines, and wider always means more', () => {
  assert.equal(B.bundle(many(B.FEW - 1, () => swing(0.7, [1, 7.5]))).bands.length, 0);
  assert.equal(B.bundle(many(B.FEW, () => swing(0.7, [1, 7.5]))).bands.length, 1);
  for (const top of [2, 5, 30, 200]) assert.ok(B.width(top, top) <= 1.15 && Math.abs(B.width(top / 2, top) * 2 - B.width(top, top)) < 1e-9);
  assert.ok(B.width(200, 200) > B.width(3, 3));
  assert.ok(many(300, (i) => B.least(i + 1)).every((v, i, l) => !i || v >= l[i - 1]));
});

test('a hit chart runs from light gray to navy with readable numbers on every step', () => {
  const steps = many(41, (i) => tone.often(i / 40));
  for (const c of steps) assert.ok(tone.contrast(c, tone.inkOn(c)) >= 4.5, `${c}: ${tone.contrast(c, tone.inkOn(c))}`);
  const light = steps.map((c) => tone.toLch(c)[0]);
  assert.ok(light.every((v, i) => !i || v < light[i - 1]), 'busier is always darker');
});

test('two rotations mean either, two players mean both', () => {
  const [a, b] = [{ k: 'rot', team: 'A', v: 1 }, { k: 'rot', team: 'A', v: 6 }];
  assert.equal(F.widens(a, b), true);
  assert.equal(F.widens({ k: 'player', num: '7' }, { k: 'player', num: '9' }), false);
});

const big = (() => {
  const { backup: b } = make({ teams: many(30, (i) => `Team ${i}`), matches: 60, seed: 5 });
  const by = Map.groupBy ? Map.groupBy(b.attacks, (a) => a.matchId) : new Map(b.matches.map((m) => [m.id, b.attacks.filter((a) => a.matchId === m.id)]));
  const tallies = b.matches.map((m) => L.tally(m, b.rallies[m.id], by.get(m.id), globalThis.VB.DEFAULT_SET_TYPES));
  return L.build(tallies, L.positions(tallies, (id) => b.teams.find((t) => t.id === id).roster));
})();

test('places run from the best, and low is best for what serves allow', () => {
  for (const [key, up] of [['hit', true], ['allow', false]]) {
    const list = L.ranked(big.people, key, 'OH', 25);
    assert.ok(list.length > 25);
    assert.ok(list.every((q) => q.p.pos === 'OH' && q.n >= 25 && q.v === L.mean(q.p.x[key])));
    assert.equal(list[0].v, Math[up ? 'max' : 'min'](...list.map((q) => q.v)));
    for (const q of list) assert.equal(q.place, 1 + list.filter((z) => (up ? z.v - q.v : q.v - z.v) > 1e-9).length);
  }
  const level = [0.2, 0.3, 0.2].map((v, i) => ({ id: i, pos: 'S', x: { hit: [40 + i, v * (40 + i), 9] } }));
  assert.deepEqual(L.ranked(level, 'hit', 'S', 10).map((q) => [q.p.id, q.place]), [[1, 1], [2, 2], [0, 2]]);
});

test('dots sit side by side, near the line, and do not hide each other while there is room', () => {
  const xs = many(120, (i) => 200 + 180 * Math.sin(i * 1.7) * Math.abs(Math.sin(i * 0.37)));
  const off = L.swarm(xs, 3, 60);
  for (let i = 0; i < xs.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(xs[i] - xs[j], off[i] - off[j]) >= 6 - 1e-6, `${i} on ${j}`);
  assert.deepEqual(L.swarm([10, 50, 90], 3, 24), [0, 0, 0]);
  assert.ok(L.swarm(many(200, () => 10), 3, 24).every((y) => Math.abs(y) <= 24), 'and never leave the row');
});
