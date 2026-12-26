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
function film(name, id, spots, { half = 1, hidden = () => false } = {}) {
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
  const sec = { Go: 0.95, 4: 1.3 }[id];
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
    frames.push({ t, blobs });
  }
  const cams = A.cameras({ marks, netH: 2.24 }, cam, W, H);
  const o = { w: W, h: H, P: cams[0], side };
  const list = K.mend(K.flights(frames, o), frames, o).map((f) => { const y = f.alone(); return { ...f, t0: y.t0, begun: f.begun || y.cut, space: y.at, blur: y.blur, speed: y.speed }; });
  const goal = A.usual(type(id));
  const pick = A.pickSets(list, side, goal);
  const rows = pick.list.map((f) => A.read(A.record(f, side, pick.half, cams.slice(1).map((Q) => f.alone(Q)).filter(Boolean), 'x'), goal));
  return { rows, half: pick.half, sec, sight: A.sight(cams, side, half, goal) };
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
