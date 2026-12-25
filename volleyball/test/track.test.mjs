import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['geometry', 'lens', 'track']) require(`../js/core/${f}.js`);
const { VB } = globalThis;
const T = VB.track;
const [W, H] = [768, 432];
const dice = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

// A camera behind the end line, and what it sees of a point of the court [x, y, height].
const pose = { p: [4.3, 18, 4.6], dir: [0, -0.985, -0.174], up: [0, -0.174, 0.985], fov: 38 };
const P = VB.lens.matrix(pose, W, H);
const see = (q) => { const c = [0, 1, 2].map((r) => P[r * 4] * q[0] + P[r * 4 + 1] * q[1] + P[r * 4 + 2] * q[2] + P[r * 4 + 3]); return [c[0] / c[2], c[1] / c[2]]; };
const size = (q) => Math.abs(see([q[0] + 0.105, q[1], q[2]])[0] - see([q[0] - 0.105, q[1], q[2]])[0]);
// A ball that goes from a to b in s seconds, with gravity and air. Air takes drag times the speed squared off a volleyball: somewhere
// between 0.012 and 0.024 a metre, depending on the ball and how hard it is hit. The throw is corrected until it lands on b.
function throwBall(a, b, s, drag) {
  const N = 300;
  let v = [0, 1, 2].map((j) => (b[j] - a[j]) / s + (j === 2 ? 4.905 * s : 0));
  let path = [];
  for (let n = 0; n < 30; n++) {
    let [p, u] = [[...a], [...v]];
    path = [p];
    for (let i = 0; i < N; i++) {
      const m = Math.hypot(...u);
      u = u.map((x, j) => x - ((drag * m * x + (j === 2 ? 9.81 : 0)) * s) / N);
      p = p.map((x, j) => x + (u[j] * s) / N);
      path.push(p);
    }
    v = v.map((x, j) => x + ((b[j] - p[j]) / s) * 0.9);
  }
  return (t) => path[Math.max(0, Math.min(N, Math.round((t / s) * N)))];
}

test('ball path: the picture of a court point is where the court lines say', () => {
  const [u, v] = see([4.5, 0, 2.24]);
  assert.ok(u > W * 0.4 && u < W * 0.6 && v > 0 && v < H);
  const near = see([4.5, 9, 0]);
  assert.ok(near[1] > v, 'the near end line is lower in the picture than the net');
});

for (const drag of [0.012, 0.018, 0.024]) test(`ball path: flights are found between flicker, with their speed, air ${drag}`, () => {
  const r = dice(11);
  const legs = [[[4, 8, 0.8], [6, 1, 2.6], 1.4], [[6, 1, 2.6], [1, 0.8, 2.9], 1.1], [[1, 0.8, 2.9], [6.5, -7, 0.3], 0.55]];
  const frames = [];
  let t0 = 1;
  const truth = legs.map(([a, b, s]) => { const f = { t0, t1: t0 + s, at: throwBall(a, b, s, drag) }; t0 += s; return f; });
  for (let k = 0; k < 150; k++) {
    const t = k / 30;
    const leg = truth.find((f) => t >= f.t0 && t < f.t1);
    const blobs = Array.from({ length: Math.floor(r() * 4) }, () => ({ x: r() * W, y: H * (0.4 + 0.6 * r()), d: 5 + r() * 8, n: 40, long: 1.3 }));
    if (leg && r() > 0.12) { const q = leg.at(t - leg.t0); const [x, y] = see(q); blobs.push({ x: x + (r() - 0.5) * 0.8, y: y + (r() - 0.5) * 0.8, d: size(q), n: 40, long: 1.1 }); }
    frames.push({ t, blobs });
  }
  const got = T.flights(frames, { w: W, h: H, P, side: false });
  for (const [i, f] of truth.entries()) {
    const g = got.find((x) => Math.min(x.t1, f.t1) - Math.max(x.t0, f.t0) > 0.6 * (f.t1 - f.t0));
    assert.ok(g, `flight ${i + 1} is found: ${got.map((x) => [x.t0, x.t1])}`);
    const mid = (Math.max(g.t0, f.t0) + Math.min(g.t1, f.t1)) / 2;
    const [a, b] = [g.at(mid), see(f.at(mid - f.t0))];
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 3, 'the path runs through the ball');
    let far = 0;
    for (let k = 0; k < 40; k++) { const [p, q] = [f.at(((f.t1 - f.t0) * k) / 40), f.at(((f.t1 - f.t0) * (k + 1)) / 40)]; far += Math.hypot(...p.map((v, j) => v - q[j])); }
    const speed = far / (f.t1 - f.t0);
    if (g.sure < 0.12) assert.ok(Math.abs(g.speed / speed - 1) < 0.15, `flight ${i + 1}: ${g.speed} against ${speed}`);
  }
  assert.ok(got.length <= truth.length + 1, `${got.length} paths for ${truth.length} flights`);
  // The same without court lines: paths, but no speeds.
  const bare = T.flights(frames, { w: W, h: H, P: null, side: false });
  assert.ok(bare.length >= 2 && bare.every((f) => !f.speed));
});

test('ball path: flicker alone is no flight', () => {
  for (const seed of [3, 8, 21]) {
    const r = dice(seed);
    const frames = Array.from({ length: 150 }, (_, k) => ({ t: k / 30, blobs: Array.from({ length: 6 }, () => ({ x: r() * W, y: r() * H, d: 5 + r() * 8, n: 40, long: 1.3 })) }));
    assert.ok(T.flights(frames, { w: W, h: H, P, side: false }).length <= 1, `seed ${seed}`);
  }
});

test('ball path: the eye sees a moving ball and not a still room', () => {
  const eye = T.eye(160, 90);
  const room = (x, y) => { const px = new Uint8ClampedArray(160 * 90 * 4); for (let j = 0; j < 90; j++) for (let i = 0; i < 160; i++) { const k = (j * 160 + i) * 4; const v = 60 + ((i * 7 + j * 13) % 40); const on = x != null && Math.hypot(i - x, j - y) < 4; px[k] = px[k + 1] = px[k + 2] = on ? 240 : v; px[k + 3] = 255; } return px; };
  for (let k = 0; k < 20; k++) eye.look(room());
  assert.equal(eye.look(room()).length, 0);
  const hits = Array.from({ length: 6 }, (_, k) => eye.look(room(40 + k * 9, 40 - k * 2)).some((b) => Math.hypot(b.x - (40 + k * 9), b.y - (40 - k * 2)) < 2));
  assert.ok(hits.filter(Boolean).length >= 5, String(hits));
});
