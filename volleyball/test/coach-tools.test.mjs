// The camera's place from the court lines, the stats file check, pairing files in a folder, and wristband cards.
// Run with: node --test volleyball/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const near = (a, b, by = 1e-6, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`);
for (const f of ['const', 'geometry', 'rally', 'stats', 'importer', 'lens', 'check', 'pairing', 'plays', 'cards']) require(`../js/core/${f}.js`);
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

/* ---------- stats file check ---------- */
const SIX = { A: ['1', '2', '3', '4', '5', '6'], B: ['11', '12', '13', '14', '15', '16'] };
// 'A1S- B12R#' and who won, as the importer would hand it over, with an attack for every A.
function match(...list) {
  const rallies = list.map(([text, won, more = {}], i) => ({
    set: 1, a: i, b: 0, serve: text[0], rotA: 1, rotB: 1, six: { A: SIX.A.slice(), B: SIX.B.slice() }, won, ...more,
    hits: text.split(' ').map((c, k) => { const [, team, num, skill, grade] = /^([AB])(\d+)([SREABDF])(.)$/.exec(c); return { team, num, skill, grade, t: i * 30 + k, at: skill === 'A' ? [1, -1] : null, to: null }; }),
  }));
  const pack = { teams: { A: { setters: ['3'], players: { 9: { libero: true } } }, B: { setters: ['13'], players: { 19: { libero: true } } } }, rallies };
  const attacks = rallies.flatMap((R, ri) => R.hits.flatMap((x, hi) => (x.skill === 'A' ? [{ id: `${ri}-${hi}`, team: x.team, num: x.num, result: VB.check.RESULT[x.grade] || 'dug', rally: [ri, hi], type: '4', contact: [1, -1], land: [7, 7], path: [], from: 'near', rotA: 1, rotB: 1, t: x.t, pass: null }] : [])));
  return { pack, attacks, find: () => VB.check.flags(pack, attacks, { lanes: { 4: 'left', X: 'right' } }), take: (f, n = 0) => VB.check.apply(pack, attacks, f.ri, f.fixes[n].edits, { won: f.fixes[n].won }) };
}
const text = (R) => R.hits.map((x) => x.team + x.num + x.skill + x.grade).join(' ');

test('rallies that fit together raise no questions', () => {
  const m = match(
    ['A1S# B12R=', 'A'], ['A1S=', 'B'], ['A1S- B12R# B13E# B14A#', 'B'], ['A1S- B12R# B13E# B14A# A2B! A5D=', 'B'],
    ['A1S+ B12R- B13E# B14A/ A2B#', 'A'], ['A1S+ B12R- B13E# B14A/ A2B# B15D=', 'A'], ['A1S- B12R# B13E# B14A=', 'A'],
    ['A1S- B12R# B13E=', 'A'], ['A1S/ B12R/ A5D# A3E# A3A#', 'A'], ['A1S! B12R! B13E# B14A! A2B+ B19D# B13E# B12A- A9D+ A3E# A4A#', 'A'],
    ['A1S- B12R# B13E- A3A#', 'A'], // a set that floated over
  );
  assert.deepEqual(m.find(), []);
});

test('a kill the rally carries on after becomes a ball in play, in the touches and in the attack', () => {
  const m = match(['A1S- B12R# B13E# B14A# A5D= A3E# A4A#', 'A']);
  const [f, ...rest] = m.find();
  assert.equal(rest.length, 0);
  assert.deepEqual([f.rule, f.hi], ['on', 3]);
  assert.match(f.why, /a kill, and then has 2 more touches/);
  assert.deepEqual(f.fixes.map((x) => x.label), ['No, it was kept up']); // the score rules out a kill
  m.take(f);
  assert.equal(text(m.pack.rallies[0]), 'A1S- B12R# B13E# B14A- A5D- A3E# A4A#');
  assert.deepEqual(m.attacks.map((a) => a.result), ['dug', 'kill']);
  assert.deepEqual(m.find(), []);
});

test('each kind of slip is found once, with an answer that settles it', () => {
  const cases = [
    ['A1S# B12R+ B13E# B14A#', 'B', 'on', 'A1S- B12R+ B13E# B14A#'],
    ['A1S# B12R= B13E# B14A#', 'B', 'on', 'A1S+ B12R- B13E# B14A#'],
    ['A1S- B12R# B13E# B14A/ A2B# B15D# B13E# B12A#', 'B', 'on', 'A1S- B12R# B13E# B14A! A2B+ B15D# B13E# B12A#'],
    ['A1S- B12R# B13E# B14A-', 'B', 'end', 'A1S- B12R# B13E# B14A#'],
    ['A1S- B12R# B13E# B14A- A5D-', 'B', 'end', 'A1S- B12R# B13E# B14A# A5D='],
    ['A1S- B12R# B13E# B14A- A2B+ B15D-', 'A', 'end', 'A1S- B12R# B13E# B14A/ A2B# B15D='],
    ['A1S- B12R# B13E# B14A=', 'B', 'won', 'A1S- B12R# B13E# B14A#'],
    ['A1S- B12R# B13E# B14A#', 'A', 'won', 'A1S- B12R# B13E# B14A='],
    ['A1S- B12R# B13E# B14A- A5D=', 'B', 'pair', 'A1S- B12R# B13E# B14A# A5D='],
    ['A1S- B12R=', 'A', 'pair', 'A1S# B12R='],
    ['A1S- B12R# B13E# B14A- A2B#', 'A', 'pair', 'A1S- B12R# B13E# B14A/ A2B#'],
  ];
  for (const [was, won, rule, now] of cases) {
    const m = match([was, won]);
    const F = m.find();
    assert.deepEqual(F.map((f) => f.rule), [rule], was);
    m.take(F[0]);
    assert.equal(text(m.pack.rallies[0]), now, was);
    assert.deepEqual(m.find(), [], now);
    for (const a of m.attacks) assert.equal(a.result, VB.check.RESULT[m.pack.rallies[0].hits[a.rally[1]].grade] || 'dug', now);
  }
});

test('wrong players: twice in a row, a block from the back row, not on the court', () => {
  const m = match(['A1S- B12R# B12E# B14A#', 'B'], ['A1S- B12R# B13E# B14A/ A6B#', 'A'], ['A1S- B12R# B13E# B18A#', 'B'], ['A9S- B19R# B13E# B14A#', 'B']);
  const F = m.find();
  assert.deepEqual(F.map((f) => [f.ri, f.rule, f.hi]), [[0, 'twice', 2], [1, 'back', 4], [2, 'court', 3]]);
  assert.deepEqual(F[1].who.nums, ['2', '3', '4']);
  VB.check.apply(m.pack, m.attacks, 0, [{ hi: 2, set: { num: '13' } }]);
  VB.check.apply(m.pack, m.attacks, 2, [{ hi: 3, set: { num: '14' } }]);
  assert.deepEqual([m.attacks[0].setterNo, m.attacks[2].num], ['13', '14']);
  assert.deepEqual(m.find().map((f) => f.rule), ['back']);
  // A substitution the file missed is one question, however many touches the sub has.
  const sub = match(...Array.from({ length: 6 }, () => ['A1S- B12R# B13E# B18A#', 'B']));
  assert.deepEqual(sub.find().map((f) => [f.ri, f.rule, f.who]), [[0, 'court', null]]);
});

test('four touches, a wrong team, a mark on the wrong side, a touch out of order, a missing point', () => {
  const four = match(['A1S- B12R# B13E# B15F# B14A#', 'B']);
  assert.deepEqual(four.find().map((f) => [f.rule, f.cut]), [['four', [1, 2, 3, 4]]]);
  const { map, put, del } = VB.check.apply(four.pack, four.attacks, 0, [{ drop: [3] }]);
  assert.deepEqual([map, put.length, del, four.attacks[0].rally], [[0, 1, 2, -1, 3], 1, [], [0, 3]]);
  assert.deepEqual(four.find(), []);

  const side = match(['A1S- B12R# B13E# A4A#', 'A']);
  assert.equal(side.find()[0].rule, 'side');

  const spot = match(['A1S- B12R# B13E# B14A#', 'B']);
  spot.pack.rallies[0].hits[3].at = [8, -1]; spot.attacks[0].contact = [8, -1];
  const [f] = spot.find();
  assert.equal(f.rule, 'spot');
  spot.take(f);
  assert.deepEqual(spot.attacks[0].contact, [1, -1]);
  assert.deepEqual(spot.find(), []);

  const time = match(['A1S- B12R# B13E# B14A#', 'B']);
  time.pack.rallies[0].hits[2].t = -8;
  assert.deepEqual(time.find().map((x) => x.rule), ['time']);

  const none = match(['A1S- B12R# B13E# B14A#', null], ['A1S=', 'B']);
  none.pack.rallies[1].a = 0; none.pack.rallies[1].b = 1;
  const [g] = none.find();
  assert.deepEqual([g.rule, g.fixes.map((x) => x.won)], ['open', ['B']]);
  none.take(g);
  assert.equal(none.pack.rallies[0].won, 'B');
});

test('answers stay through a new import of the same file, and not where the file has changed', () => {
  const rows = [['A1S- B12R# B13E# B14A# A5D- A3E# A4A#', 'A'], ['A1S- B12R# B13E# B15F# B14A#', 'B'], ['A1S- B12R# B13E# B14A-', 'B'], ['A1S- B12R# B12E# B14A#', 'B']];
  const old = match(...rows);
  const F = old.find();
  assert.equal(F.length, 4);
  old.take(F[0]);
  VB.check.apply(old.pack, old.attacks, 1, [{ drop: [3] }]);
  old.take(F[2]);
  VB.check.accept(old.pack, F[3]);
  assert.deepEqual(old.find(), []);
  const next = match(...rows);
  const { del } = VB.check.again(next.pack, old.pack, next.attacks);
  assert.deepEqual([del, next.find()], [[], []]);
  assert.deepEqual(next.pack.rallies.map(text), old.pack.rallies.map(text));
  assert.deepEqual(next.attacks.map((a) => [a.result, a.rally]), old.attacks.map((a) => [a.result, a.rally]));
  // A third copy, from the second: answers are not lost on the way.
  const third = match(...rows);
  VB.check.again(third.pack, next.pack, third.attacks);
  assert.deepEqual(third.find(), []);
  // The file was corrected since: its own version stands.
  const newer = match(['A1S- B12R# B13E# B14A- A5D- A3E# A4A#', 'A'], ...rows.slice(1));
  VB.check.again(newer.pack, old.pack, newer.attacks);
  assert.equal(newer.pack.rallies[0].first, undefined);
});

test('the sample: one clean match, and one with six slips planted in it', () => {
  require('../sample/sample-data.js');
  const S = VB.SAMPLE;
  const lanes = Object.fromEntries(VB.DEFAULT_SETTINGS.setTypes.map((t) => [t.id, t.lane]));
  const find = (id) => VB.check.flags(S.rallies[id], S.attacks.filter((a) => a.matchId === id), { lanes });
  assert.deepEqual(find('sample-m1'), []);
  assert.deepEqual(find('sample-m2').map((f) => f.rule), ['on', 'end', 'on', 'twice', 'back', 'won']);
});

/* ---------- film and stats files in one folder ---------- */
const stats = (path, a, b, date, number = null) => ({ path, name: path.split('/').pop(), a, b, date, number });
const film = (path, day = null) => ({ path, name: path.split('/').pop(), day });
const paired = (S, F) => { const { pairs, spare } = VB.pairing.pair(S, F); return [pairs.map((p) => p.films.map((f) => f.path)), spare.map((f) => f.path), pairs.map((p) => p.sets)]; };

test('dates in file names, however they are written', () => {
  const one = (t) => VB.pairing.dates(t).map((d) => `${d.year || '?'}-${d.md}`).join();
  assert.equal(one('2026-11-20_839819_LAKE-HILL.mp4'), '2026-11-20');
  assert.equal(one('20261120 lake hill.mov'), '2026-11-20');
  assert.equal(one('Lake vs Hill 11-20-26.mp4'), '2026-11-20');
  assert.equal(one('Lake vs Hill 11.20.2026.mp4'), '2026-11-20');
  assert.equal(one('Nov 20 Lake.mp4'), '?-11-20');
  assert.equal(one('20 November 2026 Lake.mp4'), '2026-11-20');
  assert.equal(one('Lake 11-20.mp4'), '?-11-20');
  assert.equal(one('IMG_4821.MOV'), '');
  assert.equal(one('Lake set 2.mp4'), '');
});

test('film finds its stats file by match number, date and teams, and says nothing when it is a guess', () => {
  const S = [
    stats('2026-11-20_839819_LAKE-HILLST.dvw', 'Lakeside University', 'Hill State University', '2026-11-20', '839819'),
    stats('2026-11-21_839900_LAKE-NORTH.dvw', 'Lakeside University', 'Northfield College', '2026-11-21', '839900'),
    stats('2026-09-05_800100_LAKE-HILLST.dvw', 'Lakeside University', 'Hill State University', '2026-09-05', '800100'),
  ];
  assert.deepEqual(paired(S, [film('839900.mp4'), film('Lakeside vs Hill State Nov 20.mp4'), film('lake-hill 9-5-26.mov'), film('IMG_4821.MOV')]),
    [[['Lakeside vs Hill State Nov 20.mp4'], ['839900.mp4'], ['lake-hill 9-5-26.mov']], ['IMG_4821.MOV'], [false, false, false]]);
  // Two matches it could be: the coach chooses.
  assert.deepEqual(paired(S, [film('Lakeside vs Hill State.mp4')])[1], ['Lakeside vs Hill State.mp4']);
  // Another day's film between the same teams is not this match.
  assert.deepEqual(paired([S[0]], [film('Lakeside vs Hill State 2025-10-02.mp4')])[1], ['Lakeside vs Hill State 2025-10-02.mp4']);
});

test('a folder for each match, and a film for each set', () => {
  const S = [stats('Hill/scout.dvw', 'Lakeside', 'Hill State', '2026-11-20'), stats('North/scout.dvw', 'Lakeside', 'Northfield', '2026-11-21')];
  assert.deepEqual(paired(S, [film('North/GOPR0012.MP4'), film('Hill/set 2.mp4'), film('Hill/set 1.mp4'), film('Hill/set 3.mp4')]),
    [[['Hill/set 1.mp4', 'Hill/set 2.mp4', 'Hill/set 3.mp4'], ['North/GOPR0012.MP4']], [], [true, false]]);
  // A set is missing: not taken as one film for each set.
  assert.deepEqual(paired([S[0]], [film('Hill/set 1.mp4'), film('Hill/set 3.mp4')])[2], [false]);
  assert.deepEqual(paired([], [film('a.mp4')]), [[], ['a.mp4'], []]);
});

test('wristband cards: numbers, sizes and what goes on them', () => {
  const C = VB.cards;
  const calls = C.suggest({ sets: [{ num: '2', type: 'Go' }, { num: '9', type: '1' }] });
  assert.deepEqual(calls.map((c) => [c.n, c.say]), [[1, 'Deep 1'], [2, 'Deep 6'], [3, 'Deep 5'], [4, 'Short 2'], [5, 'Short 3'], [6, 'Short 4'], [11, 'Go set to #2'], [12, '1 set to #9']]);
  for (const c of calls.filter((x) => x.at)) assert.equal(VB.geo.landingZone(c.at), +c.src.split('|')[1]); // the mark on the little court is in the zone it names
  assert.ok(C.valid({ calls }));
  const plays = C.suggest({ plays: [{ id: 'p1', name: 'A play with a name that goes on and on' }], sets: [{ num: '2', type: 'Go' }] }).filter((c) => c.kind === 'play');
  assert.deepEqual(plays.map((c) => c.src), ['play|p1']); // the coach's own plays instead of sets from film
  assert.ok(plays[0].say.length <= C.LONG);

  const m = C.mixed(calls);
  assert.deepEqual(m.map((c) => c.n).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
  const again = C.mixed(m);
  assert.equal(again.filter((c, i) => c.n === m[i].n).length, 0); // no call keeps its number
  assert.deepEqual(C.inOrder(m).map((c) => c.n), calls.map((c) => c.n));

  const more = C.add(calls, { id: 'x', ...C.zone(9) });
  assert.equal(more.at(-1).n, 7);
  const swap = C.renumber(more, 'x', 11);
  assert.deepEqual([swap.find((c) => c.id === 'x').n, swap.find((c) => c.say === 'Go set to #2').n], [11, 7]);
  assert.equal(C.renumber(more, 'x', 0), more);
  assert.ok(!C.valid({ calls: [calls[0], calls[0]] })); // the same number twice

  // Everything fits the window, whatever its size, and the type is as big as it can be.
  const wide = (t) => t.length * 0.42;
  for (const size of [{ w: 3.5, h: 2 }, { w: 4.75, h: 2.75 }, { w: 2, h: 1 }]) for (const windows of [1, 2, 3]) for (const n of [1, 8, 25, 60]) {
    const list = Array.from({ length: n }, (_, i) => ({ id: 'c' + i, n: i + 1, say: i % 3 ? 'Short 4' : 'Double the left side', at: i % 2 ? [1, 7] : null }));
    const L = C.layout(list, { ...size, windows }, wide);
    assert.equal(L.cells.flat().length, n);
    assert.ok(L.cells.every((c) => c.length <= L.rows * L.cols));
    assert.ok(L.rows * L.pt * C.LINE <= size.h * 72 - 16 && list.every((c) => L.pt * (C.TILE + (c.at ? C.ART : 0) + wide(c.say)) <= (size.w * 72) / L.cols));
  }
  assert.ok(C.layout(calls, { w: 4.25, h: 2.5 }, wide).pt > 12);
  assert.ok(C.layout(Array.from({ length: 60 }, (_, i) => ({ id: 'c' + i, n: i + 1, say: 'Double the left side', at: null })), { w: 3.5, h: 2 }, wide).small);
});
