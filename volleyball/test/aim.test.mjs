import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['const', 'geometry', 'flight', 'lens', 'track', 'plays', 'aim']) require(`../js/core/${f}.js`);
const { VB } = globalThis;
const { aim: A, track: K } = VB;
const [W, H] = [768, 432];
const IN = 0.0254;
const type = (id) => VB.DEFAULT_SET_TYPES.find((t) => t.id === id);
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not within ${by} of ${b}`);
const T0 = { x: 1, d: 1, h: 2.7, w: 0.9, l: 0.6, near: 0.3, sec: [0.8, 1.1], peak: null };
// A path straight down through x, d, from the hands at t 0.
const drop = (x, d, { top = 3.2, land = 1 } = {}) => ({ joined: true, p: [[0, 5.8, 0.9, 2.1, 0.02, 0.02], [land / 2, (5.8 + x) / 2, d, top, 0.02, 0.02], [land, x, d, 2.7, 0.02, 0.02], [land + 0.3, x, d, 0.1, 0.02, 0.02]] });

test('the setter’s own frame goes there and back, for both cameras and both halves', () => {
  for (const side of [true, false]) for (const half of [1, -1]) {
    const o = A.own(A.back([1.2, 0.8, 2.5], side, half), side, half);
    o.forEach((v, i) => near(v, [1.2, 0.8, 2.5][i], 1e-9, `side ${side} half ${half}`));
  }
  // Facing the net from the near half of a camera behind the court, left is left in the picture.
  assert.deepEqual(A.back([1, 0.5, 2], false, 1), [1, 0.5, 2]);
  assert.deepEqual(A.back([1, 0.5, 2], false, -1), [8, -0.5, 2]);
});

test('make, close and miss follow the target', () => {
  const call = (x, d) => A.read(drop(x, d), T0).call;
  assert.equal(call(1, 1), 'make');
  assert.equal(call(1.44, 1.29), 'make');
  assert.equal(call(1.6, 1), 'close');
  assert.equal(call(1, 1.5), 'close');
  assert.equal(call(1.9, 1), 'miss');
  assert.equal(call(1, 0.2), 'miss');
  assert.equal(A.read(drop(1, 1, { top: 2.5 }), { ...T0, h: 2.75 }).low, true, 'never as high as the target');
  assert.equal(A.read(drop(1, 1, { top: 2.5 }), { ...T0, h: 2.75 }).call, 'close', 'over the target and 10 in under it');
  assert.equal(A.read(drop(1, 1, { top: 2.6 }), { ...T0, h: 3.05 }).call, 'miss', 'more than a foot under it');
  assert.equal(A.read(drop(2.2, 1, { top: 2.7 }), { ...T0, h: 2.75 }).call, 'miss', 'low, and not over it either');
  const topped = (top) => { const q = drop(1, 1, { top }); q.p[1][1] = 1; return A.read(q, { ...T0, h: 2.75 }); };
  assert.deepEqual([2.74, 2.76, 2.9].map((t) => topped(t).call), ['close', 'make', 'make']);
  assert.deepEqual([2.74, 2.76, 2.9].map((t) => topped(t).sure > A.SURE), [false, false, true], 'a top right at the height of the target is worth a look');
  const vague = drop(1.7, 1, { top: 2.65 }); vague.p.forEach((q) => { q[1] = 1.7; q[4] = q[5] = 0.3; });
  assert.ok(A.read(vague, { ...T0, h: 2.75 }).sure < A.SURE, 'a low ball that may or may not have been over the target is worth a look');
});

test('a call near an edge is not sure, one in the middle is', () => {
  const wide = (x) => { const s = drop(x, 1); s.p.forEach((q) => { q[4] = q[5] = 0.1; }); return A.read(s, T0).sure; };
  assert.ok(wide(1) > A.SURE);
  assert.ok(wide(1.44) < A.SURE);
});

test('it says which way a set missed, as a setter would', () => {
  const ways = (x, d, T = T0, lane = 'left') => A.why(A.read(drop(x, d), T), T, lane, 5.8).map((w) => w.id);
  assert.deepEqual(ways(1, 1), []);
  assert.deepEqual(ways(1.8, 1), ['inside']);
  assert.deepEqual(ways(0.2, 1), ['wide']);
  assert.deepEqual(ways(1, 0.4), ['tight']);
  assert.deepEqual(ways(1, 1.9), ['off']);
  assert.deepEqual(ways(1, -0.1), ['over']);
  const right = { ...T0, x: 8 };
  assert.deepEqual(ways(8.8, 1, right, 'right'), ['wide']);
  assert.deepEqual(ways(7.2, 1, right, 'right'), ['inside']);
  assert.equal(A.words([{ id: 'tight', by: 0.1016 }, { id: 'wide', by: 0.9144 }]), '4 in too tight, 3 ft too wide');
});

test('time and height of the arc are scored on their own', () => {
  assert.equal(A.read(drop(1, 1, { land: 0.6 }), T0).time, 'fast');
  assert.equal(A.read(drop(1, 1, { land: 1 }), T0).time, 'ok');
  assert.equal(A.read(drop(1, 1, { land: 1.4 }), T0).time, 'slow');
  assert.equal(A.read(drop(1, 1, { land: 0.6 }), T0).call, 'make', 'a fast one through the target is still a make');
  assert.equal(A.read(drop(1, 1), T0).arc, null, 'no goal, no judgement');
  assert.equal(A.read(drop(1, 1), { ...T0, peak: [3.5, 4] }).arc, 'low');
});

test('the count goes like a shot tracker', () => {
  const rows = ['make', 'make', 'close', 'make', 'make', 'make', 'miss', 'make'].map((call, i) => ({ call, t: i }));
  const n = A.tally(rows);
  assert.deepEqual([n.n, n.make, n.close, n.miss, n.streak, n.best], [8, 6, 1, 1, 1, 3]);
  const half = A.until(rows, 4);
  assert.deepEqual([half.n, half.make, half.streak, half.best], [5, 4, 2, 2]);
  assert.equal(A.tally([]).pct, null);
});

test('the same miss again and again is told from misses all over', () => {
  const rows = (list) => list.map(([x, d]) => A.read(drop(x, d), T0));
  const tight = A.group(rows([[1, 0.6], [1.1, 0.65], [0.9, 0.55], [1.05, 0.6], [0.95, 0.62], [1, 0.58]]));
  assert.equal(tight.d.steady, true);
  assert.equal(tight.x.steady, false);
  const wild = A.group(rows([[1.8, 0.4], [0.3, 1.7], [1.7, 1.6], [0.2, 0.5], [1, 1], [1.4, 0.3]]));
  assert.equal(wild.d.steady, false);
  assert.equal(A.group(rows([[1, 1]])), null);
});

test('reading a clip again keeps what the coach said', () => {
  const set = (id, t0, more) => ({ id, t0, t1: t0 + 1, p: [[t0, 5, 1, 2, 0, 0]], ...more });
  const out = A.carry([set('n1', 2.02), set('n2', 9), set('n3', 14)], [set('a', 2, { call: 'make', num: '8' }), set('b', 9.1, { out: true }), { id: 'c', t0: 20, call: 'miss' }]);
  assert.deepEqual(out.map((x) => [x.call, x.num, x.out]), [['make', '8', undefined], [undefined, undefined, true], [undefined, undefined, undefined], ['miss', undefined, undefined]]);
});

/* ---------- sets sent through a made-up camera ---------- */
const nrm = (v) => { const m = Math.hypot(...v); return v.map((x) => x / m); };
const look = (p, q, fov) => { const dir = nrm(q.map((v, i) => v - p[i])); return { p, dir, up: nrm([0, 0, 1].map((v, i) => v - dir[2] * dir[i])), fov }; };
const CAMS = { side: look([1.2, 15.5, 1.7], [1.2, 4.5, 2.35], 42), end: look([4.9, 14.5, 1.7], [4.5, 0, 2.5], 40), high: look([4.5, 14.5, 4], [4.5, 0, 2.3], 40) };
function fly(a, b, s, k, after = 0) {
  const dt = 1 / 480;
  const n = Math.round(s / dt);
  let v = [0, 1, 2].map((j) => (b[j] - a[j]) / s + (j === 2 ? 4.905 * s : 0));
  let path;
  for (let turn = 0; turn < 25; turn++) {
    let [p, u] = [[...a], [...v]];
    path = [p];
    while (path.length <= n || (after && p[2] > 0.1)) { const m = Math.hypot(...u); u = u.map((x, j) => x - (k * K.drag(m) * m * x + (j === 2 ? 9.81 : 0)) * dt); p = p.map((x, j) => x + u[j] * dt); path.push(p); }
    v = v.map((x, j) => x + ((b[j] - path[n][j]) / s) * 0.9);
  }
  return { s: (path.length - 1) * dt, at: (t) => path[Math.max(0, Math.min(path.length - 1, Math.round(t / dt)))] };
}
function film(name, id, spots, { half = 1, hidden = () => false, ahead = 0, sec: long = null } = {}) {
  let s = 4711;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const g = () => r() + r() + r() - 1.5;
  const side = name === 'side';
  const cam = side ? 'side' : 'end';
  const P = VB.lens.matrix(CAMS[name], W, H);
  const F = Math.hypot(P[0], P[1], P[2]);
  const marks = {};
  for (const [l, z] of [[VB.lens.SPOTS[cam], 0], [VB.lens.NET[cam], 2.24]]) for (const m of l) { const [u, v, q] = K.place(P, m.at[0], m.at[1], z); if (q > 0.3 && u > 0 && u < W && v > 0 && v < H) marks[m.id] = [(u + g()) / W, (v + g()) / H]; }
  const frames = [];
  const sec = long || { Go: 0.95, 4: 1.3 }[id];
  const reps = spots.map(([x, d], i) => {
    const a = [5.8 + g() * 0.1, 0.9 + g() * 0.1, 2.15];
    const t0 = 0.6 + i * 4;
    const toss = fly([5, 5.2, 1.1], [a[0], a[1] + 0.06, a[2] - 0.08], 1.2, 1);
    const set = fly(a, [x, d, 9 * A.FT], sec, 0.85 + r() * 0.3, 1);
    return { toss, set, t0, t1: t0 + 1.2 + 0.09 };
  });
  for (let i = 0; i < spots.length * 4 * 30; i++) {
    const t = i / 30;
    const blobs = Array.from({ length: 3 }, () => ({ x: r() * W, y: H * (0.4 + 0.6 * r()), d: 5 + r() * 12, n: 40, long: 1.3 }));
    reps.forEach((q, k) => {
      const o = t < q.t0 || t > q.t1 + q.set.s ? null : t < q.t0 + 1.2 ? q.toss.at(t - q.t0) : t >= q.t1 ? q.set.at(t - q.t1) : null;
      if (!o || (t > q.t1 && hidden(k, t - q.t1))) return;
      const [u, v, z] = K.place(P, ...A.back(o, side, half));
      if (u > 3 && v > 3 && u < W - 3 && v < H - 3) blobs.push({ x: u + g() * 0.5, y: v + g() * 0.5, d: ((F * 0.21) / z) * (1 + g() * 0.08), n: 40, long: 1.1 });
    });
    frames.push({ t: t + ahead, blobs });
  }
  const cams = A.cameras({ marks, netH: 2.24 }, cam, W, H);
  const o = { w: W, h: H, P: cams[0], side };
  const see = (l) => K.mend(K.flights(l, o), l, o).map((f) => { const y = f.alone(); return { ...f, t0: y.t0, begun: f.begun || y.cut, space: y.at, blur: y.blur, speed: y.speed, others: [] }; });
  const list = see(frames);
  const goal = A.usual(type(id));
  const pick = A.pickSets(list, side, goal);
  const rows = pick.list.map((f) => A.read(A.record(f, side, pick.half, cams.slice(1).map((Q) => f.alone(Q)).filter(Boolean), 'x'), goal));
  const all = list.map((f, i) => A.record(f, side, pick.half, cams.slice(1).map((Q) => f.alone(Q)).filter(Boolean), `${name}${i}`));
  return { rows, frames, see, opts: o, goal, view: { all, picks: pick.list.map((f) => all[list.indexOf(f)]) }, half: pick.half, sec, sight: A.sight(cams, side, half, goal) };
}
const SPOTS = [[0.6, 1], [1.4, 1.1], [0.5, 0.35], [0.7, 1.9], [0.65, 0.95]];

for (const [cam, along, off] of [['side', 6, 2], ['end', 3, 8], ['high', 3, 8]]) test(`sets are found and placed from ${cam === 'side' ? 'beside the net' : cam === 'end' ? 'behind the end line' : 'up behind the end line'}`, () => {
  for (const half of cam === 'side' ? [1, -1] : [1]) for (const id of ['Go', '4']) {
    const { rows, half: got, sec, sight } = film(cam, id, SPOTS, { half });
    assert.equal(got, half, 'the half the setter is on');
    assert.equal(rows.length, SPOTS.length, `${id}: every set, and nothing else`);
    rows.forEach((r, i) => { near(r.x / IN, SPOTS[i][0] / IN, along, `${id} ${i} along the net`); near(r.d / IN, SPOTS[i][1] / IN, off, `${id} ${i} off the net`); near(r.sec, sec, 0.09, `${id} ${i} time`); });
    assert.ok(cam === 'side' ? sight.sd < sight.sx : sight.sx < sight.sd, 'it knows which direction it sees worse');
  }
});

test('a set that is lost for a moment is one set, not two', () => {
  const { rows } = film('side', '4', SPOTS, { hidden: (k, t) => k % 2 === 0 && t > 0.5 && t < 0.68 });
  assert.equal(rows.length, SPOTS.length);
  rows.forEach((r, i) => near(r.d / IN, SPOTS[i][1] / IN, 3, `${i} off the net`));
});

test('in a mixed drill each set’s kind is worked out from where it lands and how long it takes', () => {
  const goals = Object.fromEntries(['4', 'Go', '1', '5', 'Pipe'].map((id) => [id, A.usual(type(id))]));
  const at = (x, d, land) => A.guess(drop(x, d, { land }), goals);
  assert.equal(at(0.7, 1.2, 1.35), '4');
  assert.equal(at(0.9, 0.8, 0.9), 'Go');
  assert.equal(at(4.5, 0.8, 0.5), '1');
  assert.equal(at(8, 1.3, 1.2), '5');
  assert.equal(at(4.6, 2.6, 1), 'Pipe');
  assert.equal(A.guess({ id: 'by hand' }, goals), null);
});

test('targets and clips from a backup are checked', () => {
  assert.ok(A.okTarget(A.usual(type('Go'))));
  assert.ok(!A.okTarget({ ...T0, w: 0 }));
  assert.ok(!A.okTarget({ ...T0, sec: [2, 1] }));
  assert.ok(!A.okClip({ id: 'x' }));
  assert.equal(A.target(type('Go'), { Go: { x: 'a' } }).x, A.usual(type('Go')).x, 'a broken one is not used');
});

test('one sideline and both tops of the net are enough for the court lines', () => {
  const L = VB.lens;
  const [p, q] = [[-1.6, 13.4, 2.8], [-0.6, 4.5, 2]];
  const unit = (v) => { const m = Math.hypot(...v); return v.map((x) => x / m); };
  const dir = unit(q.map((v, k) => v - p[k]));
  const up = unit([0, 0, 1].map((v, k) => v - dir[2] * dir[k]));
  const P = L.matrix({ p, dir, up, fov: 45 }, W, H);
  const marks = {};
  for (const s of L.SPOTS.side.filter((x) => x.at[1] === 0)) { const [x, y] = VB.track.place(P, ...s.at, 0); marks[s.id] = [x / W, y / H]; }
  for (const s of L.NET.side) { const [x, y] = VB.track.place(P, ...s.at, 2.24); marks[s.id] = [x / W, y / H]; }
  const F = L.fit(marks, 'side', 2.24, W / H);
  assert.ok(F && F.tall);
  for (const [at, h] of [[[1, 1], 2.74], [[-3, 7], 0], [[1, 8], 2.74]]) {
    const [u, v] = F.toPicture(at, h);
    const [x, y] = VB.track.place(P, ...at, h);
    near(u * W, x, 2, `across at ${at}`);
    near(v * H, y, 2, `down at ${at}`);
  }
  const { tl, tr, ...floor } = marks;
  assert.equal(L.fit(floor, 'side', 2.24, W / H), null, 'without the net one sideline is not enough');
  assert.equal(L.fit({ ...marks, tl, tr: tl }, 'side', 2.24, W / H), null, 'and nonsense is turned away');
});

test('a ball first seen high up is followed back to the hands for its time', () => {
  // Up from 2.1 m at 6 m/s, first seen after 0.3 s.
  const z = (t) => 2.1 + 6 * t - 4.905 * t * t;
  const from = (t0, joined) => ({ joined, p: Array.from({ length: 16 }, (_, i) => { const t = t0 + i * 0.05; return [t, 5 - 3 * t, 1, z(t), 0.03, 0.03]; }) });
  for (const joined of [true, false]) near(A.begin(from(0.3, joined)), 0, 0.03, `joined ${joined}`);
  near(A.begin(from(0.05, true)), 0.05, 0.001, 'one that starts where another ended, at hand height, is believed');
});

test('setters take turns, and a turn marked by the coach counts from there', () => {
  const sets = (n, marks = {}) => Array.from({ length: n }, (_, i) => ({ turn: marks[i] }));
  assert.equal(A.turns(sets(7), ['4', '8', '9'], 2, 'turn').join(''), '4488994');
  assert.equal(A.turns(sets(7, { 3: '9' }), ['4', '8', '9'], 2, 'turn').join(''), '4489944', 'one ball too many before, right again after');
  assert.equal(A.turns(sets(5, { 2: '8' }), ['4', '8'], 0, 'turn').join(''), '44888', 'with no number of balls only the coach changes them');
  assert.equal(A.turns(sets(3, { 1: '77' }), ['4', '8'], 1, 'turn').join(''), '484', 'someone not in the drill is passed over');
});

test('challenges run for each setter by themselves', () => {
  const rows = (text, who = () => '4') => [...text].map((c, i) => ({ num: who(i), t: i + 1, set: { t0: i }, call: { o: 'make', c: 'close', x: 'miss' }[c] }));
  const first = A.play(rows('ooxoxo'), { kind: 'first', n: 3 });
  assert.deepEqual(first.rounds.map((o) => [o.no, o.n, o.make, o.done]), [[1, 4, 3, true], [2, 2, 1, false]]);
  assert.deepEqual(first.at.map((x) => x.ends), [false, false, false, true, false, false]);
  const row = A.play(rows('oocooo'), { kind: 'row', n: 3 });
  assert.deepEqual([row.rounds.length, row.rounds[0].n, row.rounds[0].done], [1, 6, true], 'close ends a streak');
  const two = A.play(rows('oxoxox', (i) => (i % 2 ? '8' : '4')), { kind: 'first', n: 3 });
  assert.deepEqual(two.rounds.map((o) => [o.num, o.make, o.done]), [['4', 3, true], ['8', 0, false]]);
  // A target that shrinks: what was a make at first is close later on.
  const asked = [];
  const shrink = A.play(rows('ooooxxx'), { kind: 'shrink', n: 3 }, (r, level) => { asked.push(level); return r.call === 'make' && level > 1 ? 'close' : r.call; });
  assert.deepEqual(asked, [0, 1, 2, 2, 2, 2, 2]);
  assert.deepEqual([shrink.rounds[0].make, shrink.rounds[0].strikes, shrink.rounds[0].done], [2, 3, true]);
  assert.ok(A.better({ kind: 'first', n: 3 }, { n: 4, make: 3 }, { n: 5, make: 3 }) && A.better({ kind: 'shrink', n: 3 }, { n: 9, make: 6 }, { n: 8, make: 5 }));
  const T = A.usual(type('Go'));
  assert.ok(A.shrunk(T, 1).w < T.w && A.shrunk(T, 0).w === T.w && A.shrunk(T, 60).w === A.FT && A.shrunk(T, 60).l === A.FT);
  assert.ok(!A.okGame({ kind: 'first', n: 0 }) && !A.okGame({ kind: 'toString', n: 3 }) && A.okGame({ kind: 'row', n: 5 }));
});

test('a hitter’s own target goes before the one for everybody', () => {
  const go = type('Go');
  const saved = { Go: { ...A.usual(go), x: 1.1 }, 'Go@11': { ...A.usual(go), x: 0.4 } };
  assert.deepEqual([A.target(go, saved, '11').x, A.target(go, saved, '2').x, A.target(go, saved).x, A.target(go, {}, '11').x], [0.4, 1.1, 1.1, A.usual(go).x]);
  assert.ok(A.owns('Go', saved, '11') && !A.owns('Go', saved, '2') && !A.owns('4', saved, '11'));
});

test('two films of one drill are lined up and each set is placed from both', () => {
  const a = film('side', 'Go', SPOTS);
  const b = film('end', 'Go', SPOTS, { ahead: 1.37 });
  const q = A.lineUp(a.view.picks, b.view.picks);
  near(q.off, 1.37, 0.03, 'how far the second clock is ahead');
  assert.equal(q.pairs, SPOTS.length);
  const sets = A.merge(a.view, b.view, q);
  assert.equal(sets.length, SPOTS.length);
  sets.forEach((x, i) => { const r = A.read(x, a.goal); assert.equal(x.eyes, 2); near(r.x / IN, SPOTS[i][0] / IN, 3, `${i} along the net`); near(r.d / IN, SPOTS[i][1] / IN, 2, `${i} off the net`); });
  // One camera lost a set: it still counts, from the other one.
  const some = A.merge({ all: a.view.all.filter((x) => x !== a.view.picks[2]), picks: a.view.picks.filter((_, i) => i !== 2) }, b.view, q);
  assert.deepEqual(some.map((x) => x.eyes), [2, 2, 1, 2, 2]);
  // One camera has the ball two pictures later: the path still begins smoothly.
  const later = (x) => ({ ...x, t0: x.t0 + 0.05, p: x.p.slice(1) });
  const rough = (x) => ({ ...x, p: x.p.map((o) => [o[0], o[1] + 0.5, o[2], o[3], 0.5, o[5], o[6]]) }); // and the first one is well off in depth, and knows it
  const smooth = A.merge({ all: a.view.all.map(rough), picks: a.view.picks.map(rough) }, { all: b.view.all.map(later), picks: b.view.picks.map(later) }, q);
  smooth.forEach((x, i) => { const [s, t, u] = x.p; assert.ok(Math.abs(s[1] - 2 * t[1] + u[1]) < 0.12 && Math.abs(s[2] - 2 * t[2] + u[2]) < 0.12, `${i} begins with a kink`); });
  assert.equal(A.lineUp(a.view.picks, []), null);
  near(A.second(A.first(9.4, { off: 1.2, rate: 1e-4 }), { off: 1.2, rate: 1e-4 }), 9.4, 1e-9, 'there and back');
});

test('a quick set taken out of the air is found, from where the pass came down', () => {
  const quick = [[4.9, 0.7], [5, 0.9], [4.8, 0.8], [4.9, 1]];
  const { frames, see } = film('end', '1', quick, { sec: 0.5, hidden: (k, t) => t > 0.3 });
  const got = A.pickSets(see(frames), false, A.usual(type('1')));
  assert.ok(got.list.length >= 3, `${got.list.length} of 4 found`);
  const r = A.read(A.record(got.list[0], false, got.half, [], 'x'), A.usual(type('1')));
  assert.ok(r && r.early > 0.05, 'and it is said that the end was worked out');
});

test('a set does not leave the hands while its pass is still on the way to them', () => {
  const { frames, opts } = film('side', 'Go', SPOTS);
  const list = K.flights(frames, opts);
  const set = list.find((f, i) => i && list[i - 1].pts.length > 11 && f.t0 - list[i - 1].t1 < 0.2);
  const said = set.t0;
  set.t0 -= 0.17; // as when the curves of the two cross at a flat angle
  const got = K.mend(list, frames, opts).find((f) => f.pts[0].t === set.pts[0].t);
  assert.ok(Math.abs(got.t0 - said) < 0.05, `begins ${(got.t0 - said).toFixed(2)} s from where it did`);
});

test('a set whose first pictures are missing is placed from where its pass came down', () => {
  const whole = film('side', 'Go', SPOTS);
  const half = film('side', 'Go', SPOTS, { hidden: (k, t) => t < 0.32 });
  assert.equal(half.rows.length, SPOTS.length, 'none is lost');
  half.rows.forEach((r, i) => { near(r.x / IN, whole.rows[i].x / IN, 9, `${i} along the net`); near(r.d / IN, whole.rows[i].d / IN, 3, `${i} off the net`); });
});

test('counting while it happens gives the same sets, each one once, and no passes', () => {
  const { frames, see, goal, rows } = film('side', 'Go', SPOTS);
  let sets = [];
  let id = 0;
  const born = [];
  for (let now = 1; now < 20; now += 0.7) {
    const some = frames.filter((f) => f.t <= now && f.t > now - 9);
    const next = A.feed(sets, see(some), { side: true, half: 1, goals: [goal], now, id: () => `n${++id}` });
    for (const x of next) if (!sets.some((o) => o.id === x.id)) born.push(now - x.t1);
    sets = next;
  }
  assert.equal(sets.length, SPOTS.length);
  assert.equal(born.length, SPOTS.length, 'nothing counted and taken back');
  assert.ok(Math.max(...born) < 1.8, `the slowest call came ${Math.max(...born).toFixed(1)} s after the set`);
  sets.forEach((x, i) => { const r = A.read(x, goal); near(r.x, rows[i].x, 0.08, `${i} along`); near(r.d, rows[i].d, 0.08, `${i} off`); });
  // Counting that begins with a ball in the air leaves that one out, and takes the next.
  const late = frames.filter((f) => f.t > sets[1].t0 + 0.1);
  const from = A.whole(see(late), late[0].t);
  const then = A.feed([], from, { side: true, half: 1, goals: [goal], now: 99, id: () => `m${++id}` });
  assert.equal(then.length, SPOTS.length - 2);
  // What the coach said stays when the same ball is looked at again.
  const kept = A.feed([{ ...sets[4], call: 'miss', seen: 1 }], see(frames.filter((f) => f.t > 11)), { side: true, half: 1, goals: [goal], now: 20, id: () => 'new' });
  assert.equal(kept.find((x) => x.id === sets[4].id).call, 'miss');
});

test('a clip with the new parts is checked too', () => {
  const c = { id: 'a', wsId: 'w', at: 1, video: { id: 'v' }, camera: 'side', type: 'Go', sets: [] };
  assert.ok(A.okClip({ ...c, setters: ['4', '8'], every: 5, hitters: { Go: ['11'] }, game: { kind: 'row', n: 5 }, second: { video: { id: 'q' }, camera: 'end', sync: { off: 1, rate: 0 } } }));
  for (const bad of [{ setters: [4] }, { every: 1.5 }, { hitters: { Go: '11' } }, { game: { kind: 'x', n: 1 } }, { second: { video: {}, camera: 'end' } }, { second: { video: { id: 'q' }, camera: 'end', sync: { off: 'x' } } }]) assert.ok(!A.okClip({ ...c, ...bad }), JSON.stringify(bad));
});

test('an arm on its way up to the ball is not where the set begins', () => {
  const { frames, see, opts, goal, view } = film('side', 'Go', SPOTS);
  const sets = view.picks.map((p) => see(frames).find((f) => Math.abs(f.t0 - p.t0) < 0.01));
  assert.equal(sets.length, SPOTS.length);
  // One picture of a hand that happens to lie on the set's own curve, 5 pictures before the ball is first seen on it.
  for (const f of sets) {
    const y = f.alone();
    const from = Math.min(...frames.filter((q) => q.t >= y.t0 - 0.001).map((q) => q.t));
    const early = frames.find((q) => q.t > from - 0.15);
    const [x, v, z] = K.place(opts.P, ...y.at(early.t));
    early.blobs.push({ x, y: v, d: (Math.hypot(opts.P[0], opts.P[1], opts.P[2]) * 0.21) / z, n: 40, long: 1.1 });
    for (const q of frames) if (q.t > early.t && q.t < from + 0.05) q.blobs = q.blobs.filter((b) => { const [bx, by] = K.place(opts.P, ...y.at(q.t)); return Math.hypot(b.x - bx, b.y - by) > 12; });
  }
  const got = A.pickSets(see(frames), true, goal);
  assert.equal(got.list.length, SPOTS.length, 'none is lost');
  got.list.forEach((f, i) => assert.ok(Math.abs(f.t0 - sets[i].t0) < 0.07, `${i} begins ${(f.t0 - sets[i].t0).toFixed(2)} s from where it did`));
});
