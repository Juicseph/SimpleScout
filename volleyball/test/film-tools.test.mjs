// The newer modules: match story, on and off, serve risk, set accuracy, the block, approach timing, finding and cutting rallies,
// player reels, two cameras and serve receive. Run with: node --test volleyball/test/
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const CORES = ['const', 'geometry', 'rally', 'stats', 'importer', 'touches', 'points', 'defense', 'season', 'flight', 'lens', 'chart', 'matchup', 'tone', 'forecast', 'plays', 'story', 'onoff', 'risk', 'wall', 'placement', 'approach', 'finder', 'spotlight', 'receive', 'angles', 'mp4cut', 'backup', 'options'];
for (const f of CORES) require(`../js/core/${f}.js`);
require('../sample/sample-data.js');
const { VB } = globalThis;
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

// Both sample matches, as the pages see them from one team's side.
const packs = VB.SAMPLE.rallies || {};
const film = VB.SAMPLE.matches.map((m) => ({ m, pack: Array.isArray(packs) ? packs.find((p) => p.matchId === m.id) : packs[m.id], attacks: VB.SAMPLE.attacks.filter((a) => a.matchId === m.id) }));
const { m, pack, attacks } = film[0];
const touches = VB.touches.list(m, pack, attacks);
const swings = VB.stats.enrichAll(attacks, m, VB.DEFAULT_SET_TYPES);
const points = VB.points.list(touches, m.teamA);

test('the chance of winning a set follows the score', () => {
  const T = VB.story;
  const at = T.setOdds(25, 0.45, 0.6);
  near(at(0, 0, true) + 0, at(0, 0, true));
  assert.ok(at(24, 23, true) > at(23, 23, true) && at(23, 23, true) > at(23, 24, true));
  assert.equal(at(25, 20, true), 1);
  assert.equal(at(20, 25, false), 0);
  near(T.setOdds(25, 0.5, 0.5)(10, 10, true), 0.5, 1e-9);
  const sets = T.tell(points);
  assert.equal(sets.reduce((n, s) => n + s.rows.length, 0), points.length);
  for (const s of sets) {
    for (const [i, r] of s.rows.entries()) { assert.ok(r.r.won ? r.swing >= 0 : r.swing <= 0); if (i) near(r.before, s.rows[i - 1].after, 1e-9); }
    if (s.won != null) near(s.rows[s.rows.length - 1].after, s.won ? 1 : 0, 1e-9);
  }
});

test('a player is on the floor when the line-up says so, and a middle is not in for the libero', () => {
  const six = ['1', '2', '3', '4', '5', '6'];
  const r = (o) => ({ six, rot: 1, serving: false, won: true, server: '9', ...o });
  const ctx = { middle: (n) => n === '6' || n === '3' || n === '1', libero: true };
  assert.equal(VB.onoff.on(r(), '3', ctx), true); // front row
  assert.equal(VB.onoff.on(r(), '6', ctx), false); // back row
  assert.equal(VB.onoff.on(r(), '6', { ...ctx, libero: false }), true);
  assert.equal(VB.onoff.on(r({ serving: true, server: '1' }), '1', ctx), true);
  const off = ['1', '2', '3', '4', '5', '7'];
  const list = [...Array(40)].map((_, i) => r({ six: i % 2 ? six : off, serving: i % 4 > 1, won: i % 2 ? i % 8 !== 1 : i % 8 === 0, rot: 1 + (i % 3) }));
  const s = VB.onoff.split(list, ['6'], { middle: () => false });
  assert.equal(s.on.rows.length + s.off.rows.length, 40);
  assert.ok(s.gap.d > 0 && s.fair.d > 0 && s.fair.n <= 40);
  assert.equal(VB.onoff.split(list.slice(0, 6), ['6'], {}).gap, null);
});

test('players always on together are one row, and a pair already shown is not repeated', () => {
  const x = (nums, ...ids) => ({ nums, on: { rows: ids.map((id) => ({ id })) } });
  const singles = VB.onoff.merged([x(['1'], 'a', 'b'), x(['8'], 'b', 'c'), x(['21'], 'a', 'b')]);
  assert.deepEqual(singles.map((q) => q.nums), [['1', '21'], ['8']]);
  const pairs = VB.onoff.merged([x(['1', '21'], 'a', 'b'), x(['1', '8'], 'b'), x(['21', '8'], 'b')], singles);
  assert.deepEqual(pairs.map((q) => q.nums), [['1', '8', '21']]);
});

test('set scores come from the last rally of each set, and an unfinished set says so', () => {
  const r = (set, a, b, won) => ({ set, a, b, won, hits: [] });
  assert.deepEqual(VB.points.sets({ rallies: [r(1, 0, 0, 'A'), r(1, 24, 22, 'A'), r(2, 24, 24, 'B'), r(3, 13, 14, 'B'), r(3, 13, 15, null)] }, 3), [
    { set: 1, a: 25, b: 22, over: true }, { set: 2, a: 24, b: 25, over: false }, { set: 3, a: 13, b: 15, over: true }]);
  assert.deepEqual(VB.points.sets(null), []);
});

test('sets are named one way everywhere', () => {
  assert.deepEqual(['1', '31', 'Go', 'Pipe', 'Slide', 'Dump'].map(VB.setName), ['1 set', '31 set', 'Go set', 'Pipe', 'Slide', 'Dump']);
});

test('a server can miss more the more the serve earns', () => {
  const serve = (num, o) => ({ num, err: false, ace: false, pass: 2, won: false, ...o });
  const both = [...Array(60)].map((_, i) => serve('9', { pass: i % 4, won: i % 4 === 0 ? i % 8 !== 0 : i % 5 === 0 }));
  const W = VB.risk.worths(both);
  assert.ok(W[0] >= W[1] && W[1] >= W[2] && W[2] >= W[3]);
  const mine = [...[...Array(20)].map((_, i) => serve('1', { ace: i < 8 })), ...[...Array(20)].map((_, i) => serve('2', { err: i < 8, pass: 3 }))];
  const t = VB.risk.table(mine, both);
  const [a, b] = ['1', '2'].map((n) => t.lines.find((l) => l.num === n));
  assert.equal(a.say, 'more');
  assert.equal(b.say, 'less');
  assert.ok(a.afford > b.afford && b.miss === 0.4 && a.miss === 0);
  near((1 - a.afford) * a.in_, t.team, 1e-9); // missing that often would earn the team's average
});

test('blockers are read from the file, and two with a gap is a kind of its own', () => {
  const W = VB.wall;
  assert.deepEqual([0, 1, 2, 3, 4, 7].map(W.kindOf), ['none', 'one', 'two', 'three', 'gap', null]);
  const kinds = W.kinds(pack, attacks);
  assert.ok(kinds.size > attacks.length * 0.5);
  const swing = (shotGroup, i) => ({ shotGroup, shot: shotGroup, zone9: i % 2 ? 1 : 7, result: 'dug' });
  const got = W.changes([...Array(12)].map((_, i) => swing(i < 10 ? 'line' : 'cross', i)), [...Array(12)].map((_, i) => swing(i < 2 ? 'line' : 'cross', i)));
  assert.equal(got[0].id, 'line');
  assert.ok(got[0].was > got[0].now && got[0].rows.length === 2);
  // a hard swing with no direction says nothing about line or cross
  assert.deepEqual(W.changes([...Array(12)].map((_, i) => swing('hard', i)), [...Array(12)].map((_, i) => swing('line', i))), []);
});

test('sets are measured against that setter’s usual ball, and quicks from the setter', () => {
  const P = VB.placement;
  const row = (i, x, lane = 'left') => ({ id: 'b' + i, a: { rally: [0, 1] }, type: lane === 'left' ? 'Go' : '1', lane, contact: [x, -1.3], result: 'kill' });
  const go = [...Array(10)].map((_, i) => row(i, i === 9 ? 2.4 : 0.8));
  const [g] = P.groups(go, new Map(go.map((r, i) => [r.id, i === 0 ? 1.5 : 1])));
  assert.deepEqual([g.near.length, g.off.length], [8, 2]);
  assert.deepEqual(P.faults(g.balls).map((f) => [f.label, f.rows.length]), [['Further right', 1], ['Slower', 1]]);
  // the setter moves along the net and the middle goes with them
  const quick = [...Array(10)].map((_, i) => row(20 + i, 3 + i * 0.4, 'middle'));
  const from = (r) => [r.contact[0] + 0.7, -1];
  assert.equal(P.groups(quick, new Map())[0].near.length < 5, true);
  const q = P.groups(quick, new Map(), () => null, 8, from)[0];
  assert.ok(q.quick && q.near.length === 10);
  near(q.usual.x, -0.7, 1e-9);
});

test('an approach is judged against the hitter’s own usual run on that set', () => {
  const A = VB.approach;
  const run = (i, leave) => ({ type: 'Go', a: { id: 'c' + i, t: 100, steps: { set: 99, start: 99 + leave, plant: 99.6, jump: 99.75 } } });
  const [g] = A.groups([run(1, -0.1), run(2, -0.1), run(3, -0.09), run(4, 0.14), run(5, -0.3)]);
  assert.deepEqual(g.runs.map((r) => r.when), ['on', 'on', 'on', 'late', 'early']);
  near(g.air.mean, 0.25, 1e-9);
  assert.equal(A.groups([run(1, 0), run(2, 0.4)])[0].runs[1].when, null); // too few to say
  assert.equal(A.whole({ t: 100, steps: { set: 99, start: 99.7, plant: 99.6, jump: 99.75 } }), false);
  assert.equal(A.measure({ t: 100, steps: { set: 99, start: 99.1 } }), null);
});

test('a typed search becomes terms, and unknown words are named', () => {
  const F = VB.finder;
  const who = { roster: [{ num: '23', name: 'Ada Marsh' }, { num: '4', name: 'L. Hart' }], types: VB.DEFAULT_SET_TYPES };
  const say = (s) => { const g = F.parse(s, who); return [g.terms.map((t) => t.text), g.lost]; };
  assert.deepEqual(say('#23, rotation 1, 2 pass, lost the point'), [['#23 plays the ball', 'Rotation 1', '2 pass', 'Lost'], []]);
  assert.deepEqual(F.parse('marsh go line', who).terms.map((t) => [t.k, t.v]), [['hit', { num: '23', type: 'Go', shot: 'line' }]]);
  assert.deepEqual(F.parse('#23 kill', who).terms.map((t) => [t.k, t.v]), [['by', ['won-kill', '23']]]);
  assert.deepEqual(F.parse('their #11 kill', who).terms.map((t) => [t.k, t.v]), [['by', ['lost-kill', '11']]]);
  assert.deepEqual(say('wobble 1 pass')[1], ['wobble']);
});

test('a search finds what it says, two of one thing mean either, and more like this keeps the clip', () => {
  const F = VB.finder;
  const ctx = F.context(swings, VB.DEFAULT_SET_TYPES);
  const find = (s) => F.find(points, F.parse(s).terms, ctx);
  assert.ok(find('rotation 1').every((r) => r.rot === 1) && find('rotation 1').length);
  assert.equal(find('rotation 1 rotation 2').length, find('rotation 1').length + find('rotation 2').length);
  assert.equal(find('won').length + find('lost').length, points.length);
  assert.ok(find('receiving 3 pass').every((r) => !r.serving && r.R.hits[1].grade === '#'));
  const mine = swings.filter((r) => r.teamId === m.teamA && r.a.rally);
  for (const row of [...mine.slice(0, 25), ...points.slice(0, 15)]) {
    const point = points.find((p) => p.id === `${m.id}:${row.a.rally[0]}`);
    const terms = F.like(row, point);
    assert.ok(F.find(points, terms, ctx).includes(point), terms.map((t) => t.text).join(', '));
    assert.ok(F.find(points, F.widen(points, terms, ctx), ctx).includes(point));
  }
});

test('a player reel takes their own best plays and mistakes, in order, and never the same second twice', () => {
  const side = (rs) => rs.filter((r) => r.teamId === m.teamA);
  const from = { swings: side(swings), serves: side(VB.touches.serves(touches)), passes: side(VB.touches.passes(touches)), digs: side(VB.touches.digs(touches)), blocks: side(VB.touches.blocks(touches)) };
  const nums = VB.stats.mix(from.swings, (r) => r.num).map((x) => x.id);
  for (const num of nums) {
    const p = VB.spotlight.pick(num, from, () => pack);
    for (const list of [p.best, p.errors]) {
      assert.ok(list.every((r) => r.num === num));
      assert.equal(new Set(list.map((r) => Math.round(r.a.t))).size, list.length);
      assert.deepEqual(list, list.slice().sort(VB.stats.order));
    }
    assert.ok(p.best.length <= 6 && p.errors.length <= 3 && p.errors.every((r) => r.result !== 'kill'));
    if (p.work) assert.ok(p.work.n >= 8 && p.work.rows.length);
  }
  // clearly the worst passer gets passing to work on
  const pass = (num, p, i) => ({ num, pass: p, a: { videoId: 'v', t: i }, m, ace: false, won: false, spot: [4, -5.5], set: 1 });
  const passes = [...[...Array(12)].map((_, i) => pass('1', i < 9 ? 0 : 3, i)), ...[...Array(30)].map((_, i) => pass('2', i < 3 ? 1 : 3, 40 + i))];
  const none = { swings: [], serves: [], digs: [], blocks: [] };
  assert.equal(VB.spotlight.pick('1', { ...none, passes }, () => null).work.label, 'Passing');
  assert.equal(VB.spotlight.pick('2', { ...none, passes }, () => null).work, null);
});

test('two moments line up a second camera, even one whose clock drifts', () => {
  const A = VB.angles;
  assert.equal(A.fit([]), null);
  assert.deepEqual(A.fit([[10, 15]]), { rate: 1, shift: 5, off: false });
  const f = A.fit([[3610, 3615.36], [10, 15]]);
  near(A.there(f, 1810), 1815.18, 1e-6);
  assert.equal(A.fit([[10, 15], [3610, 3700]]).off, true); // no clock is that far out
  assert.deepEqual(A.add([[10, 15]], 40, 45.5), [[40, 45.5]]); // close together: the newer one counts
  assert.equal(A.add([[10, 15]], 900, 905).length, 2);
});

test('serve receive knows an overlap from a legal line-up', () => {
  const R = VB.receive;
  for (const rot of R.ORDER) { const f = R.fresh(rot); assert.ok(R.valid(f)); assert.deepEqual(R.overlaps(f.spots), [], `rotation ${rot}`); assert.ok(!f.pass.includes(rot)); }
  const s = R.fresh(1).spots;
  s[5] = [3, -0.6]; // left back in front of left front and level with nobody
  assert.deepEqual(R.overlaps(s).map((o) => [o.a, o.b, o.close]), [[4, 5, false]]);
  s[5] = [1.8, -1.2];
  assert.deepEqual(R.overlaps(s).map((o) => [o.a, o.b, o.close]), [[4, 5, true]]); // legal by a foot's width
  assert.equal(R.legal(s), true);
});

test('real serves are laid against a formation, and fitting it helps', () => {
  const R = VB.receive;
  const f = R.fresh(1);
  const ball = (at) => ({ at });
  assert.equal(R.take(ball([1.8, -6.5]), f.spots, f.pass).band, 'near');
  assert.deepEqual([R.take(ball([3.15, -5.0]), f.spots, f.pass).band, R.take(ball([1, -1]), f.spots, f.pass).band], ['seam', 'open']);
  const list = R.balls(VB.touches.serves(touches).filter((r) => r.teamId === m.teamB));
  assert.ok(list.length > 20 && list.every((b) => b.at[1] < 0));
  const cost = (s) => list.reduce((n, b) => n + Math.min(...f.pass.map((z) => Math.hypot(s[z][0] - b.at[0], s[z][1] - b.at[1]))) ** 2, 0);
  const g = R.fit(list, f.spots, f.pass);
  assert.ok(cost(g) < cost(f.spots) && R.legal(g));
  assert.deepEqual([g[4], g[3]], [f.spots[4], f.spots[3]]); // only passers move
  const t = R.test(list, f.spots, f.pass);
  assert.equal(R.BANDS.reduce((n, b) => n + t[b].length, 0), list.length);
  const six = ['11', '12', '13', '14', '15', '16'];
  const [r] = R.rallies(t.near.slice(0, 1), { ...f, six, setter: '11', rot: 1 }, { six: ['1', '2', '3', '4', '5', '6'] });
  assert.deepEqual(r.stand.A['15'], f.spots[5]);
  assert.equal(r.hits[0].skill + r.hits[1].skill + r.hits[2].skill, 'SRE');
  assert.equal(r.hits[2].num, '11');
});

/* ---- cutting film ---- */
// A small MP4: every frame is a few bytes that say which frame it is. Keyframes each `gop`, B-frames shown out of order, and sound.
const u32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n) => [(n >> 8) & 255, n & 255];
const str = (s) => [...s].map((c) => c.charCodeAt(0));
const box = (type, ...kids) => { const body = kids.flat(Infinity); return [...u32(body.length + 8), ...str(type), ...body]; };
const full = (type, ...kids) => box(type, u32(0), ...kids);
function tinyMp4({ frames = 90, gop = 15, late = false } = {}) {
  const nal = (i) => { const key = i % gop === 0 && !(late && i === 30); return [...u32(4), key ? 0x65 : 0x41, ...u16(i), 7]; };
  const pics = [...Array(frames)].map((_, i) => nal(i));
  const beeps = [...Array(Math.round((frames / 30) * 50))].map((_, i) => [9, ...u16(i)]);
  const shown = (i) => { const k = i % gop; return i - k + (k === 0 ? 0 : k % 2 ? k + 1 : k - 1) + 1; }; // each pair swapped, one frame behind
  const [ftyp, moovAt] = [box('ftyp', str('isom'), u32(0), str('isom')), 0];
  void moovAt;
  const build = (base) => {
    const entry = (type, extra) => box('stsd', u32(0), u32(1), box(type, extra));
    const vEntry = entry('avc1', [Array(78).fill(0), box('avcC', [1, 66, 0, 30, 0xff, 0xe0, 0])]);
    const aEntry = entry('mp4a', Array(28).fill(0));
    const trak = (id, kind, scale, n, step, size, sizes, sd, more, at, wide) => box('trak', full('tkhd', u32(0), u32(0), u32(id), u32(0), u32(Math.round((n * step * 1000) / scale)), Array(60).fill(0)),
      box('mdia', full('mdhd', u32(0), u32(0), u32(scale), u32(n * step), u32(0)), full('hdlr', u32(0), str(kind), Array(13).fill(0)),
        box('minf', box(wide ? 'vmhd' : 'smhd', Array(wide ? 12 : 8).fill(0)), box('stbl', sd, full('stts', u32(1), u32(n), u32(step)), more, full('stsc', u32(1), u32(1), u32(n), u32(1)), full('stsz', u32(size), u32(n), sizes), full('stco', u32(1), u32(at))))));
    const vBytes = pics.flat().length;
    return box('moov', full('mvhd', u32(0), u32(0), u32(1000), u32(Math.round((frames * 1000) / 30)), Array(80).fill(0)),
      trak(1, 'vide', 3000, frames, 100, 0, pics.map((p) => u32(p.length)), vEntry, [full('stss', u32(Math.ceil(frames / gop)), [...Array(Math.ceil(frames / gop))].map((_, i) => u32(i * gop + 1))),
        full('ctts', u32(frames), pics.map((_, i) => [u32(1), u32((shown(i) - i) * 100)]))], base, true),
      trak(2, 'soun', 1000, beeps.length, 20, 3, [], aEntry, [], base + vBytes, false));
  };
  const head = ftyp.length + build(0).length + 8;
  return new Blob([new Uint8Array([...ftyp, ...build(head), ...u32(pics.flat().length + beeps.flat().length + 8), ...str('mdat'), ...pics.flat(), ...beeps.flat()])]);
}
const read = async (f, t, at) => new Uint8Array(await f.slice(t.at[at], t.at[at] + t.size[at]).arrayBuffer());

test('rallies are cut out of an MP4 without touching a frame', async () => {
  const C = VB.mp4cut;
  const file = tinyMp4();
  const src = await C.open(file);
  near(src.seconds, 3, 0.05);
  const got = await C.cut(src, [[0.6, 0.9], [2.1, 2.4]]);
  const out = await C.open(got.blob);
  const ids = [];
  for (let i = 0; i < out.video.n; i++) { const b = await read(got.blob, out.video, i); ids.push(b[5] * 256 + b[6]); assert.equal(b[7], 7); }
  assert.equal(ids[0], 15); // from the keyframe before 0.6 s
  assert.ok(ids.includes(60) && !ids.includes(45) && !ids.includes(5));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(got.sound);
  near(out.seconds, got.seconds, 0.1);
  // the sound under each piece is the sound that was there
  const heard = [];
  for (let i = 0; i < out.sound.n; i++) { const b = await read(got.blob, out.sound, i); heard.push(b[1] * 256 + b[2]); }
  assert.ok(heard[0] >= 24 && heard[0] <= 27, String(heard[0]));
  assert.ok(Math.abs(heard.length / 50 - got.seconds) < 0.05);
});

test('a cut goes back to a frame that truly starts over, and other films are turned away', async () => {
  const C = VB.mp4cut;
  const src = await C.open(tinyMp4({ late: true })); // frame 30 is marked as a keyframe but leans on the ones before
  const out = await C.cut(src, [[1.1, 1.3]]);
  near(out.pieces[0][0], src.video.sees(15), 1e-6);
  await assert.rejects(C.open(new Blob([new Uint8Array(200)])), (e) => e.cannot === true);
  const webm = new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 1, 2, 3, 4])]);
  await assert.rejects(C.open(webm), (e) => e.cannot === true);
});

test('what a decoder needs to know about a film, and which way up it is', async () => {
  const film = fs.readFileSync(new URL('../sample/setting-end-line.mp4', import.meta.url));
  const about = async (bytes) => VB.mp4cut.config(await VB.mp4cut.open(new Blob([bytes])));
  const c = await about(film);
  assert.match(c.codec, /^avc1\.[0-9a-f]{6}$/);
  assert.deepEqual([c.codedWidth, c.codedHeight, c.turn, c.description[0]], [960, 540, 0, 1]);
  // A phone writes down how it was held: nine numbers in the track's header.
  const at = film.indexOf('tkhd') + 4 + 4 + (film[film.indexOf('tkhd') + 4] === 1 ? 32 : 20) + 16;
  for (const [turn, m] of [[1, [0, 1, -1, 0]], [2, [-1, 0, 0, -1]], [3, [0, -1, 1, 0]]]) {
    const held = Buffer.from(film);
    [0, 4, 12, 16].forEach((o, i) => held.writeInt32BE(m[i] * 65536, at + o));
    assert.equal((await about(held)).turn, turn);
  }
});

test('how a match went, for either side', () => {
  const set = (a, b, over = true) => ({ a, b, over });
  const five = [set(24, 26), set(25, 19), set(25, 21), set(22, 25), set(15, 11)];
  assert.deepEqual(VB.season.result(five, 5, 'a'), { us: 3, them: 2, won: true });
  assert.deepEqual(VB.season.result(five, 5, 'b'), { us: 2, them: 3, won: false });
  assert.deepEqual(VB.season.result(five.slice(0, 4), 5, 'a'), { us: 2, them: 2, won: null });
  assert.deepEqual(VB.season.result([set(25, 20), set(12, 9, false)], 3, 'a'), { us: 1, them: 0, won: null });
  assert.deepEqual(VB.season.result([], undefined, 'a'), { us: 0, them: 0, won: null });
});

test('a logo gives a team its two colors', () => {
  const px = (...parts) => parts.flatMap(([n, ...c]) => Array.from({ length: n }, () => (c.length === 4 ? c : [...c, 255])).flat());
  const from = (...parts) => VB.tone.fromLogo(px(...parts));
  assert.deepEqual(from([500, 255, 255, 255], [300, 0, 51, 161], [90, 250, 69, 21], [400, 9, 9, 9, 0]), { main: '#0033a1', second: '#fa4515' });
  // Black covers more, but the color is what a team is known by.
  assert.deepEqual(from([600, 0, 0, 0], [400, 225, 67, 7]), { main: '#e14307', second: '#000000' });
  // One color on white, with soft edges.
  assert.deepEqual(from([300, 168, 5, 50], [12, 176, 20, 60], [400, 255, 255, 255]).second, '#ffffff');
  assert.equal(from([100, 255, 255, 255]), null);
  assert.equal(from([100, 40, 40, 40]).main, '#282828');
});

test('backups get a name a day, keep the fuller file, and only tidy up after themselves', () => {
  const B = VB.backup;
  assert.deepEqual(B.read('side-out-2026-10-17-k3f9-2.json'), { file: 'side-out-2026-10-17-k3f9-2.json', day: '2026-10-17', mark: 'k3f9', n: 2 });
  for (const no of ['side-out-backup-2026-10-17.json', 'match.dvw', 'side-out-2026-10-17-k3f9.json.crswap']) assert.equal(B.read(no), null);
  const last = { day: '2026-10-17', n: 1, matches: 3, attacks: 500 };
  assert.equal(B.turn(null, '2026-10-17', last), 1);
  assert.equal(B.turn(last, '2026-10-17', { matches: 3, attacks: 495 }), 1, 'a few tags undone');
  assert.equal(B.turn(last, '2026-10-17', { matches: 2, attacks: 400 }), 2, 'a match deleted');
  assert.equal(B.turn(last, '2026-10-17', { matches: 3, attacks: 300 }), 2, 'many tags gone');
  assert.equal(B.turn(last, '2026-10-18', { matches: 0, attacks: 0 }), 1);
  const mine = Array.from({ length: 20 }, (_, i) => B.name(`2026-10-${String(i + 1).padStart(2, '0')}`, 'aaaa'));
  const gone = B.old([...mine, ...mine.map((x) => x.replace('aaaa', 'bbbb')), 'film.mp4'], 'aaaa');
  assert.deepEqual(gone.sort(), mine.slice(0, 20 - B.KEEP).sort());
});

test('a backup finds its team again after the browser was cleared', () => {
  const B = VB.backup;
  const match = (id, ws, a, b, key) => ({ id, wsId: ws, teamA: a, teamB: b, title: 'x', date: '2026-10-17', videos: [], source: { key } });
  const json = { workspaces: [{ id: 'oldspace00001', name: 'Ridgeline ' }], teams: [{ id: 'oldteam000001', wsId: 'oldspace00001', name: 'Ridgeline' }, { id: 'oldteam000002', wsId: 'oldspace00001', name: 'Mesa' }],
    matches: [match('oldmatch00001', 'oldspace00001', 'oldteam000001', 'oldteam000002', 'k1'), match('oldmatch00002', 'oldspace00001', 'oldteam000001', 'oldteam000002', 'k2')], attacks: [{ id: 'a1', matchId: 'oldmatch00001' }], receive: { oldteam000001: { 1: 'form' } } };
  const have = { workspaces: [{ id: 'newspace00001', name: 'ridgeline' }], teams: [{ id: 'newteam000001', wsId: 'newspace00001', name: 'Ridgeline' }], matches: [match('newmatch00001', 'newspace00001', 'newteam000001', 'x', 'k1')], attacks: [], rallies: () => null };
  const got = B.rename(json, have, 'sample');
  assert.equal(got.matches[0].wsId, 'newspace00001');
  assert.equal(got.matches[0].teamA, 'newteam000001');
  assert.equal(got.matches[0].teamB, 'oldteam000002', 'a team that is not here keeps its id');
  assert.deepEqual(Object.keys(got.receive), ['newteam000001']);
  assert.deepEqual(B.compare(json, have).map((r) => [r.m.id, r.kind, r.n]).sort(), [['oldmatch00001', 'twin', 1], ['oldmatch00002', 'new', 0]]);
  const here = { ...have, matches: json.matches.map((m) => ({ ...m })), attacks: [{ id: 'a1', matchId: 'oldmatch00001' }] };
  assert.deepEqual(B.compare(json, here).map((r) => r.kind), ['same', 'same']);
  here.attacks.push({ id: 'a2', matchId: 'oldmatch00002' });
  assert.deepEqual(B.compare(json, here).map((r) => [r.m.id, r.kind]).find((x) => x[1] !== 'same'), ['oldmatch00002', 'changed']);
  assert.deepEqual([B.only(json, ['oldmatch00002']).matches.length, B.only(json, ['oldmatch00002']).attacks.length], [1, 0]);
});

test('the best option is only called one when it goes on scoring in film it has not seen', () => {
  const O = VB.options;
  let seed = 11;
  const u = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // Six hitters, four up at a time. edge: how much better 1 and 2 are than the rest, and 1 only in rotation 1.
  const season = (matches, edge) => Array.from({ length: matches * 175 }, (_, i) => {
    const rot = 1 + Math.floor(u() * 6);
    const up = [0, 1, 2, 3, 4, 5].filter((k) => (k + rot) % 3);
    const num = String(1 + up[Math.floor(u() * up.length)]);
    const pass = [3, 2, 1, 0][Math.floor(u() * 4)];
    const p = 0.28 + pass * 0.03 + (num === '2' || (num === '1' && rot === 1) ? edge : 0);
    return { m: 'm' + Math.floor(i / 175), set: 1 + (Math.floor(i / 44) % 4), num, rot, pass, type: 'Go', result: u() < p ? 'kill' : 'dug' };
  });
  const order = Array.from({ length: 10 }, (_, i) => 'm' + i);
  const yes = (matches, edge, times) => Array.from({ length: times }, () => O.test(season(matches, edge), order)).filter((t) => t.ok).length;
  assert.ok(yes(8, 0, 60) <= 8, 'hitters who are all alike almost never pass');
  assert.ok(yes(8, 0.2, 20) >= 18, 'a real difference does');
  assert.ok(O.test(season(1, 0), order).by === 'set');
  assert.ok(O.test(season(1, 0).slice(0, 60), order).few);
  const rows = season(8, 0.2);
  const M = O.train(rows);
  assert.ok(['1', '2'].includes(O.rank(rows, 1, null, M).best.num), 'in rotation 1 either of the two good ones');
  assert.deepEqual([3, 4, 6].map((rot) => O.rank(rows, rot, null, M).best.num), ['2', '2', '2'], 'elsewhere the one who is good everywhere');
  assert.ok(O.rank(rows, 4, '3', M).best.rows.every((r) => r.rot === 4 && r.pass === 3));
  // From results alone: a hitter needs three swings, and 2 of 2 is not better than 6 of 9.
  const some = [...Array(9)].map((_, i) => ({ num: '4', rot: 1, pass: 3, result: i < 6 ? 'kill' : 'dug' })).concat([...Array(2)].map(() => ({ num: '5', rot: 1, pass: 3, result: 'kill' })), [...Array(12)].map(() => ({ num: '6', rot: 1, pass: 0, result: 'dug' })));
  assert.equal(O.rank(some, 1, '3', null).best.num, '4');
  assert.equal(O.rank(some, 1, '2', null).best, null);
  assert.deepEqual([O.rank(some, 1, null, null).most.num, O.rank(some, 1, '1', null).best], ['6', null], 'nobody is best on no kills');
});
