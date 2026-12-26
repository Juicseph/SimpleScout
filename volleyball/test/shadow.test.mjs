import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['geometry', 'lens', 'shadow']) require(`../js/core/${f}.js`);
const { VB } = globalThis;
const S = VB.shadow;
const near = (a, b, d, m) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= d), `${m || ''} ${a} is not ${b}`);

// A camera at p looking at a point, with a lens that long: marks of the court as seen in the picture.
function film(cam, p, look, f = 1.4, aspect = 16 / 9) {
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => a.map((v) => v / Math.hypot(...a));
  const I = ([x, y, z]) => [x, z, y];
  const d = unit(sub(I(look), I(p)));
  const r = unit(cross(d, [0, 1, 0]));
  const u = cross(r, d);
  const pic = (q) => { const v = sub(I(q), I(p)); return [(f * dot(v, r)) / dot(v, d) / aspect + 0.5, 0.5 - (f * dot(v, u)) / dot(v, d)]; };
  const marks = Object.fromEntries([...VB.lens.SPOTS[cam].map((s) => [s, 0]), ...VB.lens.NET[cam].map((s) => [s, 2.24])].map(([s, z]) => [s.id, pic([...s.at, z])]));
  return { pic, sight: (from) => S.sight(VB.lens.pose(marks, cam, 2.24, aspect), aspect, from) };
}

test('block shadow: clicks on the picture come back as metres', () => {
  const end = film('end', [4.2, 19, 5], [4.5, 0, 1]);
  const side = film('side', [0.5, 22, 5], [0, 4.5, 1]);
  for (const [f, froms] of [[end, ['near', 'far']], [side, ['left', 'right']]]) for (const from of froms) {
    const see = f.sight(from);
    const at = (x, y, z) => see(f.pic([...VB.lens.fromAttack(from, [x, y]), z]));
    const ball = at(1.2, -0.8, 2.95);
    near(S.ballAt(ball, [1.2, -0.8]), [1.2, -0.8, 2.95], 0.03, from);
    const hand = at(1.7, S.OVER, 2.6);
    assert.equal(S.along(hand), f === side, 'only the side camera looks along the net');
    near(S.handAt(hand, f === side ? [1.7, 0.6] : null), [1.7, 2.6], f === side ? 0.06 : 0.03, from);
    assert.equal(S.handAt(at(1.7, S.OVER, 1.2), f === side ? [1.7, 0.6] : null), null, 'hands below the net are refused');
  }
});

test('block shadow: what the hands cover', () => {
  const T = { ball: [4.5, -0.8, 3], hands: [[4.5, 2.7]] };
  assert.equal(S.meets(T, [4.5, 6]), 'shadow', 'straight behind the block');
  assert.equal(S.meets(T, [0.5, 5]), 'open', 'far to the side');
  assert.equal(S.meets(T, [0.5, 0.6]), 'net', 'too close behind the net for a hard hit');
  // The edge of the hands as seen from the ball is the edge of the shadow.
  const edge = (y) => 4.5 + (S.HALF * (y + 0.8)) / (S.OVER + 0.8);
  assert.equal(S.meets(T, [edge(6) - 0.05, 6]), 'shadow');
  assert.equal(S.meets(T, [edge(6) + 0.05, 6]), 'open');
  // A ball just over the hands lands where the outline ends.
  const low = { ball: [4.5, -1.5, 3.1], hands: [[4.5, 2.35]] };
  const far = S.past(low.ball, 4.5, S.OVER, 2.45);
  assert.ok(far[1] > 4 && far[1] < 9, String(far));
  assert.equal(S.meets(low, [4.5, far[1] - 0.1]), 'shadow');
  assert.equal(S.meets(low, [4.5, far[1] + 0.1]), 'open', 'deeper than that goes over the block');
});

test('block shadow: shares, outlines and diggers', () => {
  const one = { ball: [1, -0.8, 2.9], hands: [[1.2, 2.6]] };
  const two = { ball: one.ball, hands: [[1.2, 2.6], [2.1, 2.6]] };
  const [a, b] = [S.taken(one), S.taken(two)];
  assert.ok(a > 0.05 && b > a * 1.4 && b < 0.9, `${a} ${b}`);
  assert.equal(S.taken({ ball: one.ball, hands: [] }), 0);
  // The drawn outline holds the same floor as the sums.
  const inside = (pts, [x, y]) => pts.reduce((c, p, i) => { const q = pts[(i + 1) % pts.length]; return (p[1] > y) !== (q[1] > y) && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0] ? !c : c; }, false);
  const shapes = S.outlines(two);
  let odd = 0;
  for (let x = 0.25; x < 9; x += 0.5) for (let y = 0.45; y < 9; y += 0.5) if (shapes.some((p) => inside(p, [x, y])) !== (S.meets(two, [x, y]) === 'shadow')) odd++;
  assert.ok(odd <= 4, `${odd} of 324 spots differ`);
  assert.ok(shapes.flat().every((p) => p[0] >= -1e-9 && p[0] <= 9 + 1e-9 && p[1] <= 9 + 1e-9), 'inside the court');
  assert.equal(S.digger(one, [1.3, 6]), 'shadow');
  assert.equal(S.digger(one, [8, 4]), 'open');
  const at = 1 + ((1.2 + S.HALF - 1) * (5 + 0.8)) / (S.OVER + 0.8);
  assert.equal(S.digger(one, [at, 5]), 'edge');
  const r = S.read({ shadow: { ...one, dig: [[1.3, 6], [8, 4], [at, 5]] }, land: [7.5, 4.5] });
  assert.deepEqual([r.shadow, r.edge, r.open, r.land, r.near.toFixed(2)], [1, 1, 1, 'open', '0.71']);
  assert.equal(S.read({ shadow: { ball: one.ball, hands: [] } }), null);
});
