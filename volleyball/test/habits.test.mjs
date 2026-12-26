// The middle's route, serve speed, substitutions, block timing, player goals, quick tagging, server and passer habits, block touches, and stops in play. Run with: node --test volleyball/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const CORES = ['const', 'geometry', 'rally', 'stats', 'importer', 'touches', 'points', 'defense', 'season', 'goals', 'flight', 'lens', 'chart', 'risk', 'pace', 'wall', 'beat', 'middle', 'spot', 'next', 'reach', 'subs', 'approach', 'blocktime', 'finder', 'backup', 'habits', 'deflect', 'stops'];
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

/* ---------- how fast beats the block ---------- */
const dice = (seed) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const fastBall = (rnd, open, pass = 2 + Math.floor(rnd() * 2)) => { const sec = Math.round((0.9 + rnd() * 1.1) * 100) / 100; return { sec, pass, wall: rnd() < open(sec, pass) ? 'gap' : 'two' }; };

test('the time where the block stops being late is found, and splits the sets', () => {
  const rnd = dice(11);
  const rows = Array.from({ length: 90 }, () => fastBall(rnd, (sec) => (sec < 1.3 ? 0.6 : 0.08)));
  const l = VB.beat.line(rows);
  assert.ok(l.sure && Math.abs(l.cut - 1.3) <= 0.1, `found ${l.cut}`);
  assert.equal(l.fast.length + l.slow.length, 90);
  assert.ok(l.fast.every((r) => r.sec < l.cut) && l.slow.every((r) => r.sec >= l.cut));
  assert.deepEqual(VB.beat.line(rows).luck, l.luck, 'the same answer every time');
  const b = VB.beat.bins(rows);
  assert.equal(b.reduce((n, x) => n + x.open.length + x.closed.length, 0), 90);
  assert.ok(b.every((x) => [...x.open, ...x.closed].every((r) => r.sec >= x.from - 1e-9 && r.sec < x.to)));
});

test('luck alone, or the pass alone, hardly ever makes a line', () => {
  const rnd = dice(5);
  let [luck, pass] = [0, 0];
  for (let k = 0; k < 60; k++) if (VB.beat.line(Array.from({ length: 60 }, () => fastBall(rnd, () => 0.3))).sure) luck++;
  // Good passes: quick sets and an open block. Bad ones: high sets and a closed one. Speed itself does nothing.
  for (let k = 0; k < 60; k++) if (VB.beat.line(Array.from({ length: 60 }, (_, i) => ({ ...fastBall(rnd, () => (i % 2 ? 0.55 : 0.05), i % 2 ? 3 : 1), sec: Math.round((i % 2 ? 1 + rnd() * 0.5 : 1.3 + rnd() * 0.6) * 100) / 100 }))).sure) pass++;
  assert.ok(luck <= 7 && pass <= 7, `${luck} and ${pass} of 60`);
  assert.equal(VB.beat.line(Array.from({ length: 23 }, () => fastBall(rnd, () => 0.3))).enough, false);
});

/* ---------- where the pass leaves the setter ---------- */
test('each set knows the spot it was played from, and every spot is in one area', () => {
  const at = VB.spot.spots(pack, attacks);
  assert.ok(at.size > 150);
  for (const a of attacks.filter((x) => at.has(x.id))) assert.deepEqual(at.get(a.id), pack.rallies[a.rally[0]].hits[a.rally[1] - 1].at);
  const rows = swings.filter((r) => at.has(r.id)).map((r) => ({ ...r, spot: at.get(r.id) }));
  const T = VB.spot.table(rows);
  assert.equal(T.reduce((n, x) => n + x.n, 0), rows.length);
  assert.deepEqual([[4.49, -2], [4.5, -2.01], [0, -3], [9, -3.01], [12, 0.4]].map(VB.spot.areaOf), ['near-l', 'off-r', 'off-l', 'deep-r', 'near-r']);
  assert.equal(VB.spot.spots(null, attacks).size, 0);
});

test('the spot is held against sets off the same grade', () => {
  const set = (spot, pass, lane) => ({ spot, pass, lane, pos: lane === 'middle' ? 'MB' : 'OH', result: 'dug', wall: 'two' });
  const [net, deep] = [[6, -1], [5, -5]];
  // The grade does everything here: 3 passes feed the middle wherever the setter stands.
  const flat = [...Array(20)].flatMap((_, i) => [set(net, 3, i % 2 ? 'middle' : 'left'), set(deep, 3, i % 2 ? 'middle' : 'left'), set(deep, 1, 'left'), set(net, 1, 'left')]);
  assert.ok(Math.abs(VB.spot.beyond(flat).z) < 0.01);
  // And here the spot does.
  const real = VB.spot.beyond([...Array(20)].flatMap((_, i) => [set(net, 2, i % 2 ? 'middle' : 'left'), set(deep, 2, 'left')]));
  assert.ok(real.ok && real.z > 3);
  assert.deepEqual([real.on.k, real.on.n, real.off.k, real.off.n], [10, 20, 0, 20]);
  assert.deepEqual(real.grades.map((x) => [x.grade, x.depth.id, x.n]), [[2, 'near', 20], [2, 'deep', 20]]);
  const [top] = VB.spot.stands(flat.map((r, i) => (i % 4 === 0 ? { ...r, lane: 'right' } : r)));
  assert.deepEqual([top.area, top.outcome, top.k], ['near-r', 'the ball goes right', 10]);
});

/* ---------- what comes next ---------- */
const M = { id: 'm' };
const line = (list) => list.map((x, i) => ({ id: 'n' + i, m: M, teamId: 't', set: 1, t: i, num: '7', rot: 1, result: 'dug', shotGroup: 'cross', ...x }));
test('the next swing is held against the same hitter', () => {
  // #7 tips after every block and never otherwise. #9 always tips, blocked or not, which is no change.
  const seven = [...Array(12)].flatMap((_, i) => [{ num: '7', result: i % 2 ? 'blocked' : 'dug' }, { num: '7', shotGroup: i % 2 ? 'off' : 'cross' }]);
  const nine = [...Array(12)].flatMap((_, i) => [{ num: '9', result: i % 2 ? 'blocked' : 'dug', shotGroup: 'off' }, { num: '9', shotGroup: 'off' }]);
  const at = (rows, id) => VB.next.hitters(rows).find((a) => a.id === id);
  const a = at(line(seven), 'blocked');
  assert.deepEqual([a.n, a.does.off.k, a.does.off.n], [6, 6, 6]);
  assert.ok(a.does.off.z > 3);
  const b = at(line(nine), 'blocked');
  assert.deepEqual([b.does.off.k, b.does.off.n, b.does.off.due, b.does.off.z], [6, 6, 6, 0]);
  // Together the tips of #9 are due and those of #7 are not.
  const both = at(line([...seven, ...nine]), 'blocked').does.off;
  assert.deepEqual([both.k, both.n], [12, 12]);
  assert.ok(both.due > 6 && both.due < 9);
  const top = VB.next.stands(line([...seven, ...nine])).find((t) => /swing/.test(t.outcome));
  assert.deepEqual([top.cond, top.outcome, top.k], ['After being blocked', 'the next swing: tip or roll', 12]);
});

test('a hitter in the back row is not being passed over', () => {
  // #7 gets every set in rotation 1 and none in rotation 2, where #9 gets them. After each kill the team rotates.
  const list = line([...Array(20)].map((_, i) => (i % 2 ? { num: '9', rot: 2, result: 'dug' } : { num: '7', rot: 1, result: 'kill' })));
  const [kill] = VB.next.setter(list);
  assert.deepEqual([kill.k, kill.n, kill.due], [0, 10, 0]);
  assert.equal(VB.next.stands(list).filter((t) => /set goes back/.test(t.outcome)).length, 0);
  const to9 = VB.next.setter(list, { from: '7', to: '9' })[0];
  assert.deepEqual([to9.k, to9.n], [10, 10]);
});

test('the sample counts each next swing once', () => {
  const all = VB.next.hitters(swings);
  assert.equal(all.reduce((n, a) => n + a.n, 0), VB.next.swings(swings).length);
  for (const a of all) for (const x of [...Object.values(a.does), a.again]) assert.ok(x.k <= x.n && x.n <= a.n && x.rows.length === x.k);
  const back = VB.stats.goBack(swings);
  assert.deepEqual(VB.next.setter(swings).map((a) => [a.id, a.n, a.k]), ['kill', 'dug', 'miss'].map((id) => [id, back[id].length, back[id].filter((x) => x.same).length]));
});

/* ---------- can the block get there ---------- */
test('a blocker gets as far as the time lets them', () => {
  const high = VB.reach.block(8.5, 1.8);
  assert.deepEqual([high.there, high.open, high.list.map((b) => b.job)], [2, false, ['M', 'R']]);
  const fast = VB.reach.block(8.5, 1.1);
  assert.deepEqual(fast.list.map((b) => [b.job, b.there]), [['M', false], ['R', true]]);
  const m = fast.list[0];
  assert.ok(Math.abs(m.at - (4.45 + 3.4 * 0.7)) < 0.01 && Math.abs(8.5 - m.at - 0.7 - m.short) < 0.011 && m.spare < 0);
  // A quick in the middle leaves the middle blocker alone; more time never leaves fewer.
  assert.equal(VB.reach.block(4.5, 0.45).there, 1);
  for (const x of [0.4, 2, 3.1, 4.5, 6, 8.6]) for (let t = 0.3, was = 0; t < 2.3; t += 0.05) { const n = VB.reach.block(x, t).there; assert.ok(n >= was); was = n; }
  // Starting closer helps.
  assert.equal(VB.reach.block(8.5, 1.1, { L: 1.7, M: 6, R: 7.2 }).there, 2);
});

test('the balls a hitter could get come from their own swings first', () => {
  const s = (o) => ({ team: 'A', num: '7', x: 0.6, y: -1, secs: 1.2, label: 'Go', tempo: 'T', back: false, n: 2, ...o });
  const shape = { at: [0.7, -1.1], secs: 1.35 };
  const all = [s(), s({ secs: 1.3 }), s({ secs: 1.0 }), s({ label: '4', secs: 1.7 }), s({ label: '4', secs: 1.8 }), s({ num: '9', secs: 1.5 }), s({ num: '9', x: 8.4, label: '5' })];
  const mine = VB.reach.balls(all, { team: 'A', num: '7', back: false, lane: 'L', shape });
  assert.deepEqual(mine.map((b) => [b.label, b.how, b.n, b.secs]), [['Go', 'own', 3, 1.2], ['4', 'own', 2, 1.75]]);
  assert.deepEqual(VB.reach.balls(all, { team: 'A', num: '12', back: false, lane: 'L', shape }).map((b) => [b.how, b.n]), [['team', 6]]);
  assert.deepEqual(VB.reach.balls(all, { team: 'B', num: '7', back: false, lane: 'L', shape }).map((b) => [b.how, b.secs]), [['usual', 1.35]]);
  assert.deepEqual(VB.reach.like(all, { x: 0.5, back: false, secs: 1.2 }), { n: 2, open: 0 });
});

test('the sample says how often the rule is right, and it beats guessing', () => {
  const all = VB.reach.swings(pack.rallies);
  const q = VB.reach.sure(all);
  console.log(`# the closing rule: ${all.length} swings, right on ${q.right} of ${q.n}, always ${q.says} ${q.guess}`);
  assert.ok(q.n > 100 && q.right > q.guess);
});

/* ---------- server and passer habits ---------- */
const H = VB.habits;
const M1 = { id: 'x' };
let turn = 0;
const serve = (num, at, land, o = {}) => ({ m: M1, teamId: 't', team: 'A', num, set: 1, ri: turn++, hi: 0, R: { a: turn, b: 0 }, hit: { at: [at, -9.4] }, spot: [land, 5], err: false, pass: 2, won: true, ...o });
test('a server who moves with the target is found, and one who always stands there is not judged', () => {
  const tells = Array.from({ length: 20 }, (_, i) => serve('1', 4 + (i % 10) * 0.2, 1 + (i % 10) * 0.7));
  const none = Array.from({ length: 20 }, (_, i) => serve('2', 4 + (i % 10) * 0.2, 1 + ((i * 7) % 10) * 0.7));
  const still = Array.from({ length: 20 }, (_, i) => serve('3', 7.5 + (i % 2) * 0.1, 1 + (i % 10) * 0.7));
  const few = Array.from({ length: 6 }, (_, i) => serve('4', 4 + i * 0.4, 1 + i));
  const by = Object.fromEntries(H.feet([...tells, ...none, ...still, ...few, serve('1', 0.5, 8, { err: true })]).map((l) => [l.num, l]));
  assert.ok(by[1].z > H.LUCK && Math.abs(by[2].z) < H.SURE);
  assert.deepEqual([by[1].n, by[1].halves.map((x) => x.n)], [20, [10, 10]]); // the miss is not in it
  assert.deepEqual([by[3].halves, by[3].moves, by[4].halves, by[4].moves], [null, false, null, true]);
  const c = H.clearest(by[1]);
  assert.ok(c.k / c.n > c.other.k / c.other.n);
});

test('serves are counted from the start of each turn', () => {
  turn = 0;
  const seq = ['1', '1', '1', '2', '1', '1'].map((n, i) => serve(n, 5, 5, { R: { a: i, b: 0 }, team: n === '2' ? 'B' : 'A' }));
  assert.deepEqual(H.turns(seq).map((r) => r.go), [1, 2, 3, 1, 1, 2]);
  // With a rally missing nobody knows whether the turn went on.
  assert.deepEqual(H.turns([seq[0], seq[2], seq[3]]).map((r) => r.go), [1, 1]);
});

test('first serves are held against the same server’s other serves', () => {
  // The better server gets all the long turns. Neither is any different on the first serve.
  const rows = [...Array.from({ length: 20 }, (_, i) => serve('1', 5, 5, { go: 1, won: i % 5 === 0 })), ...Array.from({ length: 5 }, (_, i) => serve('1', 5, 5, { go: 2, won: i % 5 === 0 })),
    ...Array.from({ length: 10 }, (_, i) => serve('2', 5, 5, { go: 1, won: i % 5 !== 0 })), ...Array.from({ length: 40 }, (_, i) => serve('2', 5, 5, { go: 2, won: i % 5 !== 0 }))];
  const F = H.firsts(rows);
  assert.deepEqual([F.won.first.k, F.won.first.n, F.won.rest.k, F.won.rest.n], [12, 30, 33, 45]);
  near(F.won.z, 0, 1e-9);
});

const pass = (num, grade, o = {}) => ({ m: M1, teamId: 'u', team: 'B', num, pass: grade, set: 1, rot: 1, ri: turn++, hi: 1, server: '9', next: null, ...o });
test('going back at a passer is held against how often they pass in that rotation anyway', () => {
  turn = 0;
  // Every serve at one passer is no revenge: there is nobody else to serve.
  const [poor, good] = H.again(Array.from({ length: 12 }, (_, i) => pass('5', i % 3 ? 2 : 0)));
  assert.deepEqual([poor.k, poor.n, poor.due, poor.z], [4, 4, 4, 0]);
  assert.deepEqual([good.k, good.n], [7, 7]);
  // After each poor pass the same one again, and otherwise turn by turn.
  const nums = [];
  for (let i = 0; i < 30; i++) nums.push(['5', 0], ['5', 2], ['6', 2], ['7', 2]);
  const back = H.again(nums.map(([n, g]) => pass(n, g)));
  assert.ok(back[0].k === 30 && back[0].z > 4 && back[1].z < 0 && H.because(back) > 4);
});

test('one good pass after a bad one is not yet a recovery', () => {
  turn = 0;
  const flat = Array.from({ length: 400 }, (_, i) => pass('5', ((i * i * 31 + i * 17) % 101) < 30 ? 0 : 2));
  assert.ok(Math.abs(H.recover(flat).z) < 2);
  turn = 0;
  const up = H.recover(Array.from({ length: 90 }, (_, i) => pass('5', i % 3 === 0 ? 0 : 2)));
  assert.ok(up.z < -3 && up.after.poor.length === 0 && up.after.n === 30);
  assert.equal(H.recover([pass('5', 0), pass('5', 2)]).after.n, 1);
});

test('where a passer’s ball makes the setter go', () => {
  const to = (x, y) => ({ next: { kind: 'E', team: 'B', hit: { at: [x, y] } } });
  const D = H.drags([...Array.from({ length: 6 }, () => pass('5', 3, to(6, -1))), pass('6', 1, to(3, -5)), pass('6', 2, to(8, -2)), pass('6', 0)]);
  assert.deepEqual(D.aim, [6, -1]);
  const six = H.drag(D.rows.filter((r) => r.num === '6'), D.aim);
  assert.deepEqual([six.n, six.set.length, six.left.length, six.right.length, six.deep.length, six.at], [3, 2, 1, 1, 1, [5.5, -3.5]]);
});

test('the sample gives one server away and leaves out nobody', () => {
  const serves = VB.touches.serves(touches);
  const them = H.feet(serves.filter((r) => r.teamId === m.teamB));
  assert.deepEqual(them.filter((l) => Math.abs(l.z) >= H.SURE).map((l) => l.num), ['6']);
  assert.equal(H.turns(serves).length, serves.length);
});

/* ---------- where block touches go ---------- */
test('a ball nobody played has no spot unless the file bent its line or a coach marked it', () => {
  const swing = (o) => ({ kind: 'A', hit: { at: [1, -1], mid: null, to: [7, 7], ...o } });
  const touch = (o) => ({ team: 'B', kind: 'B', hit: { at: [8, -0.1] }, next: null, prev: swing(), ...o });
  const spot = VB.deflect.spot;
  assert.equal(spot(touch()), null);
  assert.equal(spot(touch({ prev: swing({ mid: [3.25, 2] }) })), null); // straight on to where it was headed
  assert.deepEqual(spot(touch({ prev: swing({ mid: [1, 0], to: [5, 6] }) })), { at: [4, -6], how: 'file' });
  assert.deepEqual(spot(touch({ prev: swing({ to: [10, 4] }) })), { at: [-1, -4], how: 'file' }); // past the line, and still a kill
  assert.deepEqual(spot(touch(), { offBlock: [2, 3] }), { at: [7, -3], how: 'film' });
  assert.deepEqual(spot(touch({ next: { team: 'B', hit: { at: [4, -5] } } })), { at: [4, -5], how: 'file' });
  assert.deepEqual(spot(touch({ next: { team: 'A', hit: { at: [4, -5] } } })), { at: [5, 5], how: 'file' }); // back to the hitters
  assert.deepEqual([[4, -1], [4, -4], [4, -8], [4, -10], [9.5, -2], [4, 1]].map(VB.deflect.zoneOf), ['front', 'mid', 'back', 'out', 'out', null]);
});

test('the sample has balls dug off the block, away from where they were headed', () => {
  const blocks = VB.touches.blocks(touches);
  const list = VB.deflect.list(blocks);
  assert.equal(list.length, blocks.filter((r) => r.fate !== 'stuff' && r.fate !== 'fault').length);
  const kept = list.filter((r) => r.fate === 'kept');
  assert.ok(kept.length >= 10 && kept.every((r) => r.spot && r.off > 0) && list.filter((r) => r.fate === 'beaten').every((r) => r.off == null));
});

/* ---------- stops in play ---------- */
const Q = VB.stops;
// Rallies one after another: who won each, and the wait before it.
const game = (won, waits = [], o = {}) => {
  let [t, a, b, s] = [100, 0, 0, 'A'];
  const g = { id: 'g', teamA: 'us', teamB: 'them', bestOf: 5, ...o };
  return [...won].map((w, i) => {
    t += waits[i] || 20;
    const R = { set: 1, a, b, serve: s, won: w, rotA: 1, rotB: 1, hits: [{ team: s, skill: 'S', num: '1' }] };
    const p = { id: 'g:' + i, m: g, ri: i, R, set: 1, own: a, opp: b, won: w === 'A', serving: s === 'A', span: [t, t + 5], a: { videoId: 'v', t } };
    t += 5; if (w === 'A') a++; else b++; s = w;
    return p;
  });
};
test('a long wait is a stop, and the team that was losing points called it', () => {
  const pts = game('ABBBAABABA', [20, 20, 20, 20, 105, 20, 20, 90, 20, 20]);
  const F = Q.find(pts);
  assert.deepEqual(F.list.map((x) => [x.a, x.b, x.kind, x.team, x.run, x.sure]), [[1, 3, 'timeout', 'A', 3, false], [3, 4, 'other', null, 1, false]]);
  // The coach has the last word, by the score, and can name one the film does not show.
  const G = Q.find(pts, [{ set: 1, a: 1, b: 3, kind: 'media' }, { set: 1, a: 1, b: 1, kind: 'timeout', team: 'A' }]);
  assert.deepEqual(G.list.map((x) => [x.a, x.b, x.kind, x.sure]), [[1, 1, 'timeout', true], [1, 3, 'media', true], [3, 4, 'other', false]]);
});

test('film without the waiting says so, and a slow match does not stop all the time', () => {
  assert.equal(Q.find(game('ABABAB', Array(6).fill(4))).cut, true);
  const slow = Q.find(game('ABABABBB', Array(8).fill(45)));
  assert.deepEqual([slow.cut, slow.list.length], [false, 0]);
  const other = game('ABAB'); other.slice(2).forEach((p) => { p.a = { ...p.a, videoId: 'w' }; });
  assert.equal(Q.breaks(other)[1].secs, null); // two files, two clocks
});

test('the first team to 15 is a media timeout, but not in the last set', () => {
  const won = 'B'.repeat(15) + 'A'; const waits = won.split('').map((_, i) => (i === 15 ? 110 : 20));
  assert.equal(Q.find(game(won, waits)).list[0].kind, 'media');
  assert.equal(Q.find(game(won, waits, { bestOf: 1 })).list[0].kind, 'timeout');
});

test('a timeout is worth what the team won, against what it usually does', () => {
  const pts = game('ABBABBBAAB', [20, 20, 20, 105, 20, 20, 20, 105, 20, 20]);
  const F = Q.find(pts);
  const w = Q.worth(F.list, pts, 'us');
  assert.deepEqual([w.n, w.k, w.before, w.after, w.five, w.of, w.rows.length], [2, 2, 2.5, 0, 4, 8, 2]);
  assert.equal(Q.worth(F.list, pts, 'them').n, 0);
  assert.equal(w.alone.n, 1); // 1–3 down two in a row and played on
});

test('a challenge finds its rally, and one nobody was sure of is no loss', () => {
  const pts = game('ABAB');
  const c = { id: 'c', set: 1, a: 1, b: 1, call: 'touch', team: 'A', result: 'changed', t: 0 };
  assert.equal(Q.rallyOf(c, pts), pts[2]);
  assert.equal(Q.rallyOf({ ...c, a: 9 }, pts), null);
  assert.deepEqual([c, { ...c, call: 'nonsense' }, { ...c, team: null }, null].map(Q.valid), [true, false, false, false]);
  const [t] = Q.tally(['changed', 'stood', 'open', 'changed'].map((result) => ({ c: { ...c, result } })), () => 'x');
  assert.deepEqual([t.n, t.changed.length, t.stood.length], [4, 2, 1]);
});

test('the sample’s stops and challenges all belong to a rally', () => {
  const pts = VB.points.list(touches, m.teamA);
  const F = Q.find(pts, m.stops);
  assert.deepEqual([F.list.length, F.cut], [m.stops.length, true]);
  assert.ok(F.list.every((x) => x.sure) && m.challenges.length === 4 && m.challenges.every((c) => Q.valid(c) && Q.rallyOf(c, pts)));
});

/* ---------- the wait before the serve ---------- */
// Serves by hand: who, which serve of the turn, how long the wait was, and whether it was missed.
const timedServe = (i, num, go, wait, err = false, id = 'g') => [{ m: { id }, ri: i, num, go, err, pass: err ? null : 2, won: !err, teamId: 'us' }, [`${id}:${i}`, wait]];
const onClock = (list) => { const x = list.map((r) => timedServe(...r)); return VB.habits.clock(x.map((r) => r[0]), new Map(x.map((r) => r[1]))); };
test('waits come from the rallies, without the timeouts, and not from film that was cut', () => {
  const pts = game('ABBBAABABA', [20, 21, 22, 23, 105, 24, 25, 26, 27, 28]);
  const W = VB.habits.waits(pts);
  assert.deepEqual([...W.at], [['g:1', 21], ['g:2', 22], ['g:3', 23], ['g:5', 24], ['g:6', 25], ['g:7', 26], ['g:8', 27], ['g:9', 28]]);
  assert.equal(W.cut, 0);
  const short = VB.habits.waits(game('ABABAB', Array(6).fill(4)));
  assert.deepEqual([short.at.size, short.cut], [0, 1]);
});

test('a server is quick or slow against their own usual, and first serves against first serves', () => {
  // First serves take 5 seconds longer. One server is slow all the time, and only one serve of each kind was rushed.
  const list = [];
  let i = 0;
  for (const [num, base] of [['1', 20], ['2', 26]]) for (const go of [1, 2, 3, 1, 2, 3, 1, 2]) list.push([i, num, go, base + (go === 1 ? 5 : 0) + (i++ % 8) * 0.01]);
  list.push([i++, '1', 1, 21], [i++, '2', 2, 22]);
  const C = onClock(list);
  const rushed = C.rows.filter((r) => r.off < -2);
  assert.deepEqual(rushed.map((r) => [r.num, r.wait]).sort(), [['1', 21], ['2', 22]]);
  assert.ok(C.rows.filter((r) => !rushed.includes(r)).every((r) => Math.abs(r.off) < 0.2), 'a first serve or a slow server is not slow for them');
  assert.ok(C.first > C.later + 3);
});

test('rushing is told from a server who misses a lot', () => {
  const rush = [], wild = [];
  let i = 0;
  // Every miss of these two comes on a quick one.
  for (const num of ['1', '2']) for (let k = 0; k < 20; k++) rush.push([i++, num, 2, 20 + k * 0.1, k < 7]);
  // Here one server is quick and wild, the other slow and safe, but neither misses more when they hurry.
  for (const [num, base, miss] of [['1', 16, 2], ['2', 26, 10]]) for (let k = 0; k < 20; k++) wild.push([i++, num, 2, base + k * 0.1, k % miss === 0]);
  const R = onClock(rush), W = onClock(wild);
  assert.deepEqual([R.err.quick.k, R.err.quick.n, R.err.slow.k, R.err.slow.n], [14, 20, 0, 20]);
  assert.ok(R.err.z > VB.habits.LUCK);
  assert.ok(Math.abs(W.err.z) < 1);
  // Too few serves to have a usual.
  const few = onClock(rush.slice(0, 5));
  assert.deepEqual([few.n, few.rows.length, few.lines[0].judged], [5, 0, false]);
});

test('two gyms that go at different speeds do not make a server look rushed', () => {
  const list = [];
  for (let k = 0; k < 14; k++) { list.push([k, '1', 2, 18 + (k % 3) * 0.1, false, 'fast']); list.push([k, '1', 2, 30 + (k % 3) * 0.1, false, 'slow']); }
  assert.ok(onClock(list).rows.every((r) => Math.abs(r.off) < 0.3));
});
