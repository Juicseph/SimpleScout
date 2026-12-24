// The middle's route, serve speed, substitutions, block timing, player goals and quick tagging. Run with: node --test volleyball/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const CORES = ['const', 'geometry', 'rally', 'stats', 'importer', 'touches', 'points', 'defense', 'season', 'goals', 'flight', 'lens', 'chart', 'risk', 'pace', 'wall', 'middle', 'subs', 'approach', 'blocktime', 'finder', 'backup'];
for (const f of CORES) require(`../js/core/${f}.js`);
require('../sample/sample-data.js');
const { VB } = globalThis;
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const copy = (x) => JSON.parse(JSON.stringify(x));

const m = VB.SAMPLE.matches[0];
const pack = VB.SAMPLE.rallies[m.id];
const attacks = VB.SAMPLE.attacks.filter((a) => a.matchId === m.id);
const touches = VB.touches.list(m, pack, attacks);
const swings = VB.stats.enrichAll(attacks, m, VB.DEFAULT_SET_TYPES);

/* ---------- the middle's route ---------- */
test('a set knows the route the middle ran, and a match without routes says so', () => {
  const routes = VB.middle.routes(pack, attacks);
  for (const a of attacks.filter((x) => routes.has(x.id))) {
    const set = pack.rallies[a.rally[0]].hits[a.rally[1] - 1];
    assert.equal(set.skill, 'E');
    assert.equal(routes.get(a.id), VB.middle.isRoute(set.code) ? set.code : VB.middle.NONE);
  }
  assert.ok(routes.size > 100);
  const second = VB.SAMPLE.matches[1];
  assert.equal(VB.middle.routes(VB.SAMPLE.rallies[second.id], VB.SAMPLE.attacks.filter((a) => a.matchId === second.id)), null);
});

const ball = (route, lane, o = {}) => ({ route, lane, pos: lane === 'middle' ? 'MB' : 'OH', type: '4', wall: 'two', result: 'dug', pass: 3, ...o });
test('a slide set to the middle is the middle getting it, wherever the route went', () => {
  const G = VB.middle.goes;
  assert.equal(G({ pos: 'MB', lane: 'right', type: 'Slide' }), 'middle');
  assert.equal(G({ pos: 'OPP', lane: 'right', type: '5' }), 'right');
  assert.equal(G({ pos: 'OH', lane: 'middle', type: '1' }), null); // a pin hitting in the middle is neither
  assert.equal(G({ pos: null, lane: 'right', type: 'Slide' }), 'middle');
  const [x] = VB.middle.table([ball('KS', 'right', { pos: 'MB', type: 'Slide' }), ball('KS', 'left', { wall: 'one', result: 'kill' }), ball('KS', 'left')]);
  assert.deepEqual([x.n, x.mid.length, x.rest.length, x.seen.length, x.open.length, x.kills.length], [3, 1, 2, 2, 1, 1]);
});

test('routes are compared with other routes, and few balls say nothing', () => {
  const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const rows = [...many(20, (i) => ball('K1', i < 16 ? 'right' : 'left')), ...many(40, (i) => ball('KB', i < 4 ? 'right' : 'left')), ...many(30, () => ball(VB.middle.NONE, 'right'))];
  const [top] = VB.middle.stands(rows);
  assert.equal(top.route === 'K1' ? top.k + '/' + top.n : 'other', 'K1' === top.route ? `${top.k}/20` : 'other');
  const right = VB.middle.stands(rows).find((x) => x.route === 'K1' && x.outcome === 'the ball goes right');
  assert.deepEqual([right.k, right.n, right.share, right.base], [16, 20, 0.8, 0.1]); // the 30 with no route are not in it
  assert.deepEqual(VB.middle.stands(rows.slice(0, 26)), []);
});

test('whether any route opens the block is worked out inside each pass', () => {
  // Good passes open the block by themselves here, and the route adds nothing. All the routes come off good passes.
  const make = (n, pass, route, open) => Array.from({ length: n }, (_, i) => ball(route, 'left', { pass, wall: i < open ? 'one' : 'two' }));
  const flat = [...make(40, 3, 'K1', 20), ...make(20, 3, VB.middle.NONE, 10), ...make(10, 1, 'K1', 1), ...make(50, 1, VB.middle.NONE, 5)];
  const a = VB.middle.anyRoute(flat);
  assert.deepEqual([a.on.k, a.on.n, a.off.k, a.off.n], [21, 50, 15, 70]);
  near(a.z, 0, 1e-9);
  const real = VB.middle.anyRoute([...make(40, 3, 'K1', 30), ...make(40, 3, VB.middle.NONE, 6)]);
  assert.ok(real.ok && real.z > 4);
});

/* ---------- serve speed ---------- */
test('a serve’s speed is its path over its time', () => {
  // 18 m along the floor in 1 s: at least 18 m/s, and a little more for the arc.
  const v = VB.pace.mph([4.5, -9], [4.5, 9], 1, false) / 2.23694;
  assert.ok(v > 18 && v < 18.6, v);
  assert.ok(VB.pace.mph([4.5, -9], [4.5, 9], 0.8, true) > VB.pace.mph([4.5, -9], [4.5, 9], 1, true));
  assert.equal(VB.pace.mph(null, [4.5, 9], 1), null);
  assert.equal(VB.pace.mph([4.5, -9], [4.5, 9], 0), null);
});

test('only serves with exact times count, in three equal parts and two halves', () => {
  const serves = VB.touches.serves(touches);
  const timed = VB.pace.timed(serves);
  assert.ok(timed.length > 60 && timed.every((r) => !r.err && r.sec > 0.4 && r.sec < 2.2));
  const loose = serves.map((r) => ({ ...r, hit: { ...r.hit, exact: false } }));
  assert.equal(VB.pace.timed(loose).length, 0);
  const bands = VB.pace.bands(timed);
  const n = bands.map((b) => timed.filter(b.has).length);
  assert.equal(n[0] + n[1] + n[2], timed.length); // everyone in one and only one
  assert.equal(VB.pace.bands(timed.slice(0, 11)), null);
  const W = VB.risk.worths(serves);
  const one = VB.stats.mix(timed, (r) => r.team + r.num).map((x) => VB.pace.halves(x.rows, W)).filter(Boolean);
  assert.ok(one.length > 1);
  for (const h of one) assert.ok(Math.min(...h.fast.map((r) => r.mph)) >= Math.max(...h.slow.map((r) => r.mph)));
});

/* ---------- substitutions ---------- */
test('a turn of the rotation is not a substitution, and two trading places is not either', () => {
  const C = VB.subs.changed;
  const six = ['1', '2', '3', '4', '5', '6'];
  assert.deepEqual(C(six, ['2', '3', '4', '5', '6', '1']), []);
  assert.deepEqual(C(six, ['2', '3', '9', '5', '6', '1']), [{ out: '4', in: '9', spot: 3 }]);
  assert.deepEqual(C(six, ['2', '1', '3', '4', '5', '6']), []);
});

// 4 for 1 whenever 1 comes up to serve, and back when 4 reaches the front row.
function season(skip = -1) {
  let six = ['1', '2', '3', '5', '6', '7'];
  const rows = [];
  let n = 0;
  for (let i = 0; i < 36; i++) {
    if (i) six = [...six.slice(1), six[0]];
    if (six[0] === '1' && i) { if (n !== skip) six = six.map((x) => (x === '1' ? '4' : x)); n++; }
    if (six[3] === '4') six = six.map((x) => (x === '4' ? '1' : x));
    rows.push({ m, set: 1, six: six.slice(), won: i % 3 > 0, serving: true, own: i, opp: 0 });
  }
  return rows;
}
test('the same two are swapped at the same place, and a time it was left out is counted', () => {
  const all = VB.subs.patterns(season());
  assert.equal(all.swaps.length, 1);
  const [x] = all.swaps;
  assert.deepEqual([x.off, x.on, x.in.spot, x.in.serves, x.out.spot], [['1'], ['4'], 1, true, 4]);
  assert.deepEqual([x.in.taken, x.in.chances], [x.ins.length, x.ins.length]);
  assert.equal(x.stints.reduce((k, s) => k + s.net, 0), x.stints.reduce((k, s) => k + s.won - s.lost, 0));
  const [y] = VB.subs.patterns(season(1)).swaps;
  assert.deepEqual([y.in.taken, y.in.chances], [x.ins.length - 1, x.ins.length]);
});

test('the sample’s subs are found on both sides', () => {
  const [a, b] = [m.teamA, m.teamB].map((t) => VB.subs.patterns(VB.points.list(touches, t)));
  assert.deepEqual([a.swaps[0].off, a.swaps[0].on], [['9'], ['17']]);
  assert.deepEqual([b.swaps[0].off.concat(b.swaps[0].on).sort()], [['5', '6']]);
});

/* ---------- block timing ---------- */
const B = VB.blockTime;
test('a jump is early or late by the time before contact', () => {
  const a = { t: 10, blockAt: { hit: 10.1, by: { 9: 9.8, 4: 9.6, 14: 9.95 } } };
  assert.deepEqual(['9', '4', '14'].map((n) => [B.gap(a, n), B.when(B.gap(a, n))]), [[0.3, 'on'], [0.5, 'early'], [0.15, 'late']]);
  assert.deepEqual([0.4, 0.401, 0.2, 0.199, -0.1].map(B.when), ['on', 'early', 'on', 'late', 'late']);
  assert.equal(B.gap(a, '7'), null);
  assert.equal(B.contact({ t: 10, contactFix: 0.2 }), 10.2);
  assert.equal(B.contact({ t: 10, steps: { hit: 10.3 } }), 10.3); // contact marked for the run-up is good here too
  assert.deepEqual(B.front({ six: ['1', '2', '3', '4', '5', '6'] }), ['4', '3', '2']);
  assert.equal(B.any({ blockAt: { hit: 1, by: {} } }), false);
});

test('the sample’s blockers: every mark is counted once, and #14 goes early', () => {
  const faced = VB.touches.defended(swings.filter((r) => r.teamId !== m.teamA), () => pack)
    .map((r) => ({ ...r, six: pack.rallies[r.a.rally[0]].six.A }));
  const by = B.blockers(faced);
  const marks = attacks.reduce((n, a) => n + Object.keys((a.blockAt || { by: {} }).by).length, 0);
  assert.equal(by.reduce((n, g) => n + g.n, 0), marks);
  for (const g of by) assert.equal(g.early.length + g.on.length + g.late.length, g.n);
  const novak = by.find((g) => g.num === '14');
  assert.ok(novak.usual > B.EARLY && novak.early.length > novak.late.length);
});

/* ---------- player goals ---------- */
const metric = (key) => VB.season.METRICS.find((k) => k.key === key);
test('a target is read the way a coach types it', () => {
  const P = (t, k) => VB.goals.parse(t, metric(k));
  assert.deepEqual(['.250', '250', '0.25', ' .25 '].map((t) => P(t, 'hit')), [0.25, 0.25, 0.25, 0.25]);
  assert.deepEqual(['35', '35%', '.35', '35.5'].map((t) => P(t, 'kill')), [0.35, 0.35, 0.35, 0.355]);
  assert.deepEqual(['2.1', '2,1', '3'].map((t) => P(t, 'pass')), [2.1, 2.1, 3]);
  assert.deepEqual(['', 'good', '4', '-1'].map((t) => P(t, 'pass')), [null, null, null, null]);
  assert.equal(P('0', 'miss'), 0); // no missed serves is a goal, no kills is not
  assert.equal(P('0', 'kill'), null);
  for (const k of VB.goals.metrics()) for (const v of [0.1, 0.25]) assert.equal(P(VB.goals.typed(v, k), k.key), v);
});

test('each match is held against the goal, with what it lacked', () => {
  const x = (...vals) => ({ vals, n: vals.length, v: vals.reduce((a, b) => a + b, 0) / vals.length, m: {} });
  const hit = { metric: metric('hit'), list: [x(1, 1, 0, 0), x(1, 0, 0, -1, 0, 0, 0, 0)], mean: 2 / 12, n: 12 };
  const g = VB.goals.status(hit, 0.25);
  assert.deepEqual([g.met, g.times, g.list.map((q) => q.met), g.last.lacks, g.need], [false, 1, [true, false], 2, '2 more kills or 2 fewer errors']);
  const miss = { metric: metric('miss'), list: [x(1, 0, 0, 0, 0, 0, 0, 0, 0, 0)], mean: 0.1, n: 10 };
  assert.deepEqual([VB.goals.status(miss, 0.1).met, VB.goals.status(miss, 0.05).need], [true, '1 fewer missed serve']);
});

test('goals from a backup: nonsense is left out, and the coach’s own win', () => {
  const file = { t1: { 11: { hit: 0.3, fly: 9, pass: 7 } }, t2: 'x' };
  assert.deepEqual(VB.goals.clean(file), { t1: { 11: { hit: 0.3 } } });
  assert.deepEqual(VB.goals.join(file, { t1: { 11: { hit: 0.2, ace: 0.1 }, 8: { pass: 2 } } }), { t1: { 11: { hit: 0.2, ace: 0.1 }, 8: { pass: 2 } } });
  assert.deepEqual(VB.goals.clean(null), {});
});

/* ---------- quick tagging ---------- */
// Two sides, who won each rally, and the pack that tagging it live gives.
function live(wins, { six = false, first = 'A' } = {}) {
  let ctx = { ...VB.rally.freshCtx('end'), serve: first, ...(six ? { six: { A: ['1', '2', '3', '4', '5', '6'], B: ['11', '12', '13', '14', '15', '16'] } } : {}) };
  const p = VB.chart.emptyPack();
  wins.split('').forEach((w, i) => {
    const R = VB.chart.open(ctx, { id: 'v', ix: 0 }, 'r' + i);
    const srv = VB.chart.usual(R, 'S', R.serve, null);
    R.hits.push({ id: 's' + i, skill: 'S', team: R.serve, num: srv, t: i * 20 });
    Object.assign(R, { quick: true, won: w, till: i * 20 + 8 });
    p.rallies.push(R);
    ctx = VB.rally.point(ctx, w, true);
  });
  return { p, ctx };
}
const rules = { turns: true, server: (r) => VB.chart.usual(r, 'S', r.serve, null) };
const shape = ({ p, ctx }) => JSON.stringify([p.rallies.map((r) => [r.a, r.b, r.serve, r.rotA, r.rotB, r.six, r.won, r.hits[0].team, r.hits[0].num]), ctx.a, ctx.b, ctx.serve, ctx.rotA, ctx.rotB, ctx.six]);

test('correcting who won gives what tagging it right would have', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 300; k++) {
    const wins = Array.from({ length: 3 + Math.floor(rnd() * 30) }, () => (rnd() < 0.5 ? 'A' : 'B')).join('');
    const i = Math.floor(rnd() * wins.length);
    const right = wins.slice(0, i) + (wins[i] === 'A' ? 'B' : 'A') + wins.slice(i + 1);
    const o = { six: k % 2 > 0, first: k % 3 ? 'A' : 'B' };
    const got = live(wins, o);
    const R = got.p.rallies[i];
    const was = R.won;
    R.won = right[i];
    VB.chart.follow(got.p, R, was, got.ctx, rules);
    assert.equal(shape(got), shape(live(right, o)), `${wins} at ${i}`);
    // And one taken out altogether.
    const cut = live(wins, o);
    const gone = cut.p.rallies[i];
    const by = gone.won;
    gone.won = null;
    VB.chart.follow(cut.p, gone, by, cut.ctx, rules);
    cut.p.rallies.splice(i, 1);
    assert.equal(shape(cut), shape(live(wins.slice(0, i) + wins.slice(i + 1), o)), `${wins} without ${i}`);
  }
});

test('a rotation set by hand in between stays, and rallies with their touches keep their server', () => {
  const g = live('ABAB');
  for (const r of g.p.rallies.slice(2)) r.rotB = ((r.rotB + 1) % 6) + 1; // the coach put B two on from here
  const [before] = [g.p.rallies.map((r) => r.rotB)];
  g.p.rallies[0].won = 'B';
  VB.chart.follow(g.p, g.p.rallies[0], 'A', g.ctx, rules);
  assert.notDeepEqual(g.p.rallies.map((r) => r.rotB), before);
  assert.equal(((before[2] - g.p.rallies[2].rotB) % 6 + 6) % 6, ((before[1] - g.p.rallies[1].rotB) % 6 + 6) % 6 - 1 + (g.p.rallies[1].serve === 'B' ? 0 : 1));
  const h = live('AAA');
  delete h.p.rallies[1].quick;
  h.p.rallies[0].won = 'B';
  VB.chart.follow(h.p, h.p.rallies[0], 'A', h.ctx, rules);
  assert.deepEqual(h.p.rallies.map((r) => [r.a, r.b, r.serve]), [[0, 0, 'A'], [0, 1, 'A'], [1, 1, 'A']]); // the score moves, the server was seen
});

test('quick rallies count as points and never as serves, passes or endings', () => {
  const { p } = live('AABBA', { six: true });
  const match = { ...m, id: 'x' };
  const list = VB.touches.list(match, p, []);
  const points = VB.points.list(list, m.teamA);
  assert.equal(points.length, 5);
  assert.deepEqual(points.map((r) => [r.won, r.quick, r.first, r.span[1] - r.span[0]]), [[true, true, null, 8], [true, true, null, 8], [false, true, null, 8], [false, true, null, 8], [true, true, null, 8]]);
  assert.equal(points[0].server, '1');
  assert.equal(VB.touches.serves(list).length, 0);
  assert.deepEqual(VB.touches.clock(match, p, []), []);
  assert.deepEqual(VB.points.summary(points).first, null);
  assert.ok(points.every((r) => VB.points.endOf(r.end)));
  assert.deepEqual(VB.points.sets(p), [{ set: 1, a: 3, b: 2, over: false }]);
  assert.deepEqual(VB.chart.told(p), []);
  assert.equal(VB.finder.find(points, VB.finder.parse('short rally').terms, { swings: new Map() }).length, 0);
  assert.equal(VB.finder.find(points, VB.finder.parse('lost').terms, { swings: new Map() }).length, 2);
});

test('touches turn a quick rally into a full one once they say how it ended', () => {
  const { p } = live('A');
  const [R] = p.rallies;
  const add = (o) => VB.chart.add(R, { id: 'h' + R.hits.length, num: '5', ...o });
  add({ skill: 'R', team: 'B', t: 1.2, q: 3 });
  add({ skill: 'A', team: 'B', t: 3 });
  assert.deepEqual([R.quick, R.won, R.till], [true, 'A', 8]);
  const teams = { A: { roster: [] }, B: { roster: [] } };
  assert.equal(VB.chart.sync(p, m, [], { teams, offOf: () => null }).put.length, 0); // no result yet, so no attack in the reports
  R.hits[2].end = 'win';
  VB.chart.settle(R);
  assert.deepEqual([R.quick, R.till, R.won], [undefined, undefined, 'B']);
  assert.equal(VB.chart.sync(p, m, [], { teams, offOf: () => null }).put.length, 1);
  assert.deepEqual(copy(VB.chart.told(p)), [0]);
});
