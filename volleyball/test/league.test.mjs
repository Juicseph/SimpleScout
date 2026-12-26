// Many matches as one league, on a made-up library whose teams have known strengths. Run with: node --test volleyball/test/league.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['const', 'geometry', 'rally', 'stats', 'importer', 'statfiles', 'touches', 'points', 'tone', 'season', 'league', 'beaten']) require(`../js/core/${f}.js`);
const { make } = require('./library.cjs');
const { VB } = globalThis;
const { league: L, beaten: B, stats: S } = VB;

const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a} and ${b}`);
function read(o) {
  const { backup: b, truth } = make({ teams: Array.from({ length: o.n || 50 }, (_, i) => `Team ${i}`), ...o });
  const by = S.groupBy(b.attacks, (a) => a.matchId);
  const tallies = b.matches.map((m) => L.tally(m, b.rallies[m.id], by.get(m.id), VB.DEFAULT_SET_TYPES));
  const roster = (id) => b.teams.find((t) => t.id === id).roster;
  const lg = L.build(tallies, L.positions(tallies, roster));
  return { b, truth, tallies, lg, avg: L.averages(lg.people), roster };
}
const big = read({ matches: 110, seed: 3, twin: true });

test('the averages are the plain numbers of every swing and pass at the position', () => {
  const { b, avg, lg } = big;
  const worth = { kill: 1, error: -1, blocked: -1, dug: 0 };
  for (const pos of ['OH', 'MB', 'OPP']) {
    const l = b.attacks.filter((a) => a.pos === pos);
    near(avg[pos].hit.v, l.reduce((n, a) => n + worth[a.result], 0) / l.length, 1e-9, `${pos} hitting`);
    assert.equal(avg[pos].hit.n, l.length);
    near(avg[pos].kill.v, l.filter((a) => a.result === 'kill').length / l.length, 1e-9, `${pos} kill %`);
  }
  const grade = { '#': 3, '+': 2, '-': 1, '/': 0, '=': 0 };
  const passes = Object.values(b.rallies).flatMap((p) => p.rallies.flatMap((r) => r.hits.filter((x) => x.skill === 'R')));
  near(avg.all.pass.v, passes.reduce((n, x) => n + grade[x.grade], 0) / passes.length, 1e-9, 'pass average');
  const back = passes.filter((x) => x.num === '2');
  near(avg.DS.pass.v, back.reduce((n, x) => n + grade[x.grade], 0) / back.length, 1e-9, 'pass average of the liberos');
  assert.equal(avg.S.hit.v, null, 'setters who never swing have no hitting average');
  assert.equal(avg.all.players, lg.people.length);
  // A number a position never makes is not 0, it is nothing.
  assert.equal(avg.MB.pass.v, null);
});

test('more matches move the averages, and a conference has its own', () => {
  const half = L.averages(L.build(big.tallies.slice(0, 40), L.positions(big.tallies, big.roster)).people);
  assert.notEqual(half.all.pass.v, big.avg.all.pass.v);
  assert.ok(half.all.pass.n < big.avg.all.pass.n);
  const some = L.averages(big.lg.people.filter((p) => +p.teamId.slice(5) < 10));
  assert.equal(some.OH.players, 20);
});

test('a position comes from the files by vote, and what the coach gave wins when no file said it', () => {
  const y = (m, guess, said) => ({ m: { id: m, teamA: 'a', teamB: 'b' }, people: { A: new Map([['4', { num: '4', guess, said }]]), B: new Map() } });
  const three = [y('1', 'OH', 5), y('2', 'OPP', 1), y('3', 'OH', 5)];
  assert.equal(L.positions(three, () => [])('a', '4'), 'OH');
  assert.equal(L.positions(three, () => [{ num: '4', pos: 'MB' }])('a', '4'), 'MB', 'the coach changed it');
  assert.equal(L.positions(three, () => [])('a', '9'), null);
});

test('taking opponents into account brings a hitter closer to what they really are', () => {
  let [raw, fair, n] = [0, 0, 0];
  for (const seed of [11, 12, 13]) {
    // Defenses that differ a lot, so there is something to take out.
    const { truth, lg, avg } = read({ matches: 110, seed, n: 60, defense: 0.12 });
    const st = L.strength(lg, 'hit', avg);
    const real = (p) => { const t = truth[+p.teamId.slice(5)]; return t.hit + t.people.find((x) => x.num === p.num).hit; };
    const list = lg.people.filter((p) => ['OH', 'OPP', 'MB'].includes(p.pos)).map((p) => [p, L.adjusted(p, 'hit', st)]).filter(([, a]) => a && a.v != null && a.n >= 60);
    // The same scale: how far from the position's average, against how far their real skill is.
    for (const [p, a] of list) { const d = real(p); const b0 = avg[p.pos].hit.v; raw += (a.raw - b0 - d) ** 2; fair += (a.v - b0 - d) ** 2; n++; }
  }
  assert.ok(n > 200);
  assert.ok(fair < raw * 0.97, `squared error ${raw / n} before, ${fair / n} after`);
});

test('an opponent is judged only by its matches against others', () => {
  const { lg, avg } = read({ matches: 1, seed: 2, n: 2 });
  const st = L.strength(lg, 'hit', avg);
  for (const p of lg.people) { const a = L.adjusted(p, 'hit', st); if (a) { assert.equal(a.v, null); assert.equal(a.known, 0); } }
  const st2 = L.strength(big.lg, 'hit', big.avg);
  const team = big.lg.team.get('lib-t0');
  const a = L.adjusted(team, 'hit', st2);
  for (const f of a.faced) assert.equal(f.d == null, !big.b.matches.some((m) => [m.teamA, m.teamB].includes(f.vs) && ![m.teamA, m.teamB].includes('lib-t0')));
  assert.equal(a.faced.reduce((k, f) => k + f.n, 0), a.n);
});

test('what wins sets: hitting better nearly always goes with winning, and every set counts once', () => {
  const sets = L.setsOf(big.tallies);
  const list = L.wins(sets);
  const of = (k) => list.find((w) => w.key === k);
  assert.ok(of('hit').share > 0.85 && of('hit').n <= sets.length);
  for (const w of list) { assert.equal(w.rows.filter((r) => r.won).length, w.k); assert.ok(w.lo <= w.share && w.share <= w.hi); }
  // By hand, from the attacks: the side that hit better.
  const worth = { kill: 1, error: -1, blocked: -1, dug: 0 };
  let [k, n] = [0, 0];
  for (const s of sets) {
    const e = (t) => { const l = big.b.attacks.filter((a) => a.matchId === s.m.id && a.set === s.set && a.team === t); return l.reduce((x, a) => x + worth[a.result], 0) / l.length; };
    const [a, b] = [e('A'), e('B')];
    if (Math.abs(a - b) < 1e-9) continue;
    n++; if ((a > b) === (s.won === 'A')) k++;
  }
  assert.deepEqual([of('hit').k, of('hit').n], [k, n]);
  const { bands } = L.ladder(sets, 'hit');
  assert.ok(bands.length >= 3 && bands.every((x, i) => !i || x.share > bands[i - 1].share), 'the better the hitting, the more sets won');
  assert.equal(bands.reduce((x, b) => x + b.n, 0), sets.length * 2);
});

test('the team that plays the same way comes first, and the check on halves says it can be trusted', () => {
  const units = big.lg.teams.filter((t) => t.x.hit[0] >= 40);
  const got = L.nearest(big.lg.team.get('lib-t0'), units, L.TEAM);
  assert.equal(got.list[0].u.id, 'lib-t1');
  assert.ok(got.list[0].like > 0.5 && got.list.every((x) => x.like <= 1));
  const c = L.check(units, L.TEAM);
  assert.ok(c.ahead > 0.85, `${c.ahead}`);
  const setters = big.lg.people.filter((p) => p.pos === 'S');
  const at = L.nearest(setters.find((p) => p.teamId === 'lib-t0'), setters, L.PLAYER.S).list.findIndex((x) => x.u.teamId === 'lib-t1');
  assert.ok(at >= 0 && at < 5, `their setter is ${at + 1} of ${setters.length - 1}`);
});

/* ---------- how they got beat ---------- */
const match = (id, a, b) => ({ id, teamA: a, teamB: b, date: '2026-10-01' });
const rows = (m, set, n, make) => Array.from({ length: n }, (_, i) => ({ m, set, num: '5', ...make(i) }));
const EMPTY = { own: [], faced: [], points: [], passes: [], serves: [], theirServes: [], digs: [] };

test('what was different in the lost sets is found, and nothing else', () => {
  const m = match('m', 'us', 'them');
  const all = B.sets([m], () => [{ set: 1, a: 25, b: 20, over: true }, { set: 2, a: 20, b: 25, over: true }, { set: 3, a: 22, b: 25, over: true }, { set: 4, a: 3, b: 2, over: false }], 'us');
  assert.deepEqual(all.map((s) => [s.set, s.won]), [[1, true], [2, false], [3, false]], 'a set that was not finished is left out');
  assert.deepEqual(B.sets([m], () => [{ set: 1, a: 25, b: 20, over: true }], 'them')[0].won, false);
  const d = {
    ...EMPTY,
    // Same hitting in every set, but twice as much on the left in the lost ones.
    faced: [1, 2, 3].flatMap((set) => rows(m, set, 60, (i) => ({ result: ['kill', 'dug', 'dug', 'error'][i % 4], phase: 'first', lane: (set === 1 ? i % 10 < 4 : i % 10 < 8) ? 'left' : 'right' }))),
    // Number 9 passed badly in the lost sets, number 5 as always.
    passes: [1, 2, 3].flatMap((set) => rows(m, set, 40, (i) => ({ num: i % 2 ? '9' : '5', pass: i % 2 && set > 1 ? (i % 4 === 1 ? 1 : 0) : 2 + (i % 3 === 0 ? 1 : 0) }))),
  };
  const [lost, won] = [all.filter((s) => !s.won), all.filter((s) => s.won)];
  const list = B.compare(d, lost, won);
  const why = B.reasons(list);
  const ids = why.map((x) => x.id);
  assert.ok(ids.includes('lane-left') && ids.includes('pass-9') && ids.includes('own-pass'));
  assert.ok(!ids.includes('hit') && !ids.includes('pass-5') && !ids.includes('lane-right') && !ids.includes('at-9'), ids.join());
  const nine = why.find((x) => x.id === 'pass-9');
  assert.ok(nine.sure && nine.rows.every((r) => r.num === '9' && r.set > 1 && r.pass <= 1), 'its clips are the bad passes in the lost sets');
  assert.deepEqual([list.find((x) => x.id === 'lane-left').lost, list.find((x) => x.id === 'lane-left').won], [0.8, 0.4]);
});

test('luck alone is seldom called certain', () => {
  const { random } = require('./library.cjs');
  let [sure, runs] = [0, 60];
  for (let s = 1; s <= runs; s++) {
    const R = random(s);
    const m = match('m', 'us', 'them');
    const all = B.sets([m], () => [1, 2, 3, 4].map((set) => ({ set, a: set % 2 ? 25 : 20, b: set % 2 ? 20 : 25, over: true })), 'us');
    const swing = (set) => rows(m, set, 35, () => ({ result: R.pick({ kill: 4, dug: 4, error: 1, blocked: 1 }), phase: R.pick({ first: 1, trans: 1 }), lane: R.pick({ left: 4, middle: 3, right: 2, back: 1 }), shotGroup: R.pick({ line: 1, cross: 2, off: 1 }), zone9: R.pick({ 1: 2, 5: 2, 6: 2, 7: 1, 8: 1, 9: 1 }), num: R.pick({ 1: 1, 2: 1, 3: 1 }) }));
    const pass = (set) => rows(m, set, 22, () => ({ pass: +R.pick({ 0: 1, 1: 3, 2: 4, 3: 4 }), num: R.pick({ 7: 1, 8: 1, 9: 1 }) }));
    const serve = (set) => rows(m, set, 22, () => ({ ace: R.u() < 0.08, err: R.u() < 0.1, zone: R.pick({ 1: 2, 5: 2, 6: 2, 3: 1 }) }));
    const each = (f) => [1, 2, 3, 4].flatMap(f);
    const d = { own: each(swing), faced: each(swing), points: [], passes: each(pass), serves: each(serve), theirServes: each(serve), digs: each((set) => rows(m, set, 20, () => ({ up: R.u() < 0.6 }))) };
    if (B.reasons(B.compare(d, all.filter((x) => !x.won), all.filter((x) => x.won))).some((x) => x.sure)) sure++;
  }
  assert.ok(sure / runs < 0.1, `something certain in ${sure} of ${runs} matches where nothing was different`);
});

test('a team that won no set is held against everyone', () => {
  const m = match('m', 'us', 'them');
  const lost = B.sets([m], () => [{ set: 1, a: 10, b: 25, over: true }], 'us');
  const d = { ...EMPTY, faced: rows(m, 1, 40, (i) => ({ result: i % 2 ? 'kill' : 'dug', phase: 'first' })) };
  const got = B.reasons(B.compare(d, lost, [], (k) => ({ hit: { v: 0.2, sd: 0.7, n: 5000 }, first: { v: 0.35, sd: 0.48, n: 3000 } })[k]));
  assert.ok(got.some((x) => x.id === 'hit' && x.all && x.won === 0.2));
  assert.deepEqual(B.compare(d, lost, [], () => null), [], 'and with no average either, nothing is said');
});
