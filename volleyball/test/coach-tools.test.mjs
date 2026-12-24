// The camera's place from the court lines, the stats file check, pairing files in a folder, and wristband cards.
// Run with: node --test volleyball/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const near = (a, b, by = 1e-6, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`);
for (const f of ['const', 'geometry', 'rally', 'lens']) require(`../js/core/${f}.js`);
const { VB } = globalThis;

/* An ordinary camera at p looking at `at` ([x, y, height]), tipped by roll. Gives the picture point of a court point. */
function camera(p, at, fov, roll = 0, aspect = 16 / 9) {
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const unit = (a) => a.map((v) => v / Math.hypot(...a));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
  const w = ([x, y, z]) => [x, z, y];
  const [P, dir] = [w(p), unit(sub(w(at), w(p)))];
  const r0 = unit(cross(dir, [0, 1, 0]));
  const u0 = cross(r0, dir);
  const right = r0.map((v, i) => v * Math.cos(roll) + u0[i] * Math.sin(roll));
  const up = u0.map((v, i) => v * Math.cos(roll) - r0[i] * Math.sin(roll));
  const f = 0.5 / Math.tan((fov * Math.PI) / 360);
  return { dir: w(dir), up: w(up), see: (q) => { const d = sub(w(q), P); const z = dot(d, dir); return [(f * dot(d, right)) / z / aspect + 0.5, 0.5 - (f * dot(d, up)) / z]; } };
}
const clicked = (cam, C, ids, shake = 0) => {
  let n = 7;
  const r = () => { n = (n * 16807) % 2147483647; return (n / 2147483647 - 0.5) * 2 * shake; };
  const marks = {};
  for (const s of VB.lens.SPOTS[cam]) if (!ids || ids.includes(s.id)) marks[s.id] = C.see([...s.at, 0]).map((v) => v + r());
  for (const s of VB.lens.NET[cam]) if (!ids || ids.includes(s.id)) marks[s.id] = C.see([...s.at, 2.24]).map((v) => v + r());
  return marks;
};

test('where the camera stood comes back from the clicked court lines', () => {
  for (const [cam, p, at, fov, roll] of [
    ['end', [4.5, 19, 5.2], [4.5, 0, 1], 38, 0],
    ['end', [1.2, 16, 3.1], [5, -1, 0.5], 62, 0.04],
    ['side', [0.8, 21, 6], [0, 4, 0.8], 44, -0.02],
  ]) {
    const C = camera(p, at, fov, roll);
    const got = VB.lens.pose(clicked(cam, C), cam, 2.24, 16 / 9);
    got.p.forEach((v, i) => near(v, p[i], 0.02, 'place'));
    near(got.fov, fov, 0.1, 'lens');
    got.dir.forEach((v, i) => near(v, C.dir[i], 1e-3, 'way it looks'));
    got.up.forEach((v, i) => near(v, C.up[i], 1e-3, 'up'));
    assert.ok(got.off < 1e-6);
  }
});

test('shaky clicks still land the picture close, and four corners are enough', () => {
  const C = camera([5.5, 18, 4.4], [4.4, 0, 1], 45);
  const got = VB.lens.pose(clicked('end', C, null, 0.003), 'end', 2.24, 16 / 9);
  assert.ok(got.off < 0.006, `off by ${got.off}`);
  const again = camera(got.p, got.p.map((v, i) => v + got.dir[i]), got.fov);
  for (const q of [[2, -6, 0], [7, 3, 1.8], [4.5, 0, 2.24]]) { const [a, b] = [C.see(q), again.see(q)]; near(a[0], b[0], 0.012); near(a[1], b[1], 0.012); }
  const four = VB.lens.pose(clicked('end', C, ['nl', 'nr', 'fl', 'fr']), 'end', 2.24, 16 / 9);
  assert.ok(four.off < 1e-4 && Math.abs(four.p[2] - 4.4) < 0.2);
  assert.equal(VB.lens.pose({ nl: [0, 1] }, 'end'), null);
});

test('a sheet for drawing on the floor goes there and back', () => {
  const C = camera([4.5, 19, 5.2], [4.5, 0, 1], 38);
  const video = { court: [{ from: 0, marks: clicked('end', C), netH: 2.24 }] };
  const S = VB.lens.sheet({ camera: 'end' }, video, 3, 16 / 9);
  for (const p of [[1, 2], [8, -7], [4.5, 0]]) { const q = S.from(S.to(p)); near(q[0], p[0], 1e-6); near(q[1], p[1], 1e-6); }
  assert.equal(VB.lens.sheet({ camera: 'end' }, {}, 0, 16 / 9), null);
});
