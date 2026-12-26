// Adding or replacing a match's .dvw or .xml later. Run with: node --test volleyball/test/files.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['const', 'geometry', 'rally', 'stats', 'importer', 'statfiles', 'touches', 'check']) require(`../js/core/${f}.js`);
require('../sample/sample-data.js');
const fixture = require('./fixture.cjs');
const { VB } = globalThis;
const { importer, statfiles: F } = VB;

const NAME = '2026-10-17_900001_MADE-UP';
const dvw = (o, id = 'sample-m1') => ({ name: NAME + '.dvw', text: fixture.dvw(VB, id, o) });
const xml = (o, id = 'sample-m1') => ({ name: NAME + '.xml', text: fixture.xml(VB, id, o) });
const parse = (...files) => importer.parse(files);
const copy = (x) => JSON.parse(JSON.stringify(x));
const types = (m) => Object.fromEntries(m.codes.map((c) => [c.key, c.type]));
const PASS = Object.fromEntries(importer.PASS_GRADES.map((g) => [g.id, g.pass]));
const mid = (l) => l.slice().sort((a, b) => a - b)[Math.floor(l.length / 2)];

/* What the app does with a file, without the app around it. */
function bring(m, old) {
  const match = old ? old.match : { id: 'M', videos: [{ id: 'V' }], bestOf: m.bestOf };
  if (old) F.keepTimes(m, match, old.pack);
  const file = m.attacks.map((a) => a.t);
  const attacks = importer.build(m, { match, types: types(m), pass: PASS, side: 'near', lanes: {} });
  const got = old ? F.takeOver(attacks, file, old.attacks, { matchId: 'M', pack: old.pack, kind: (match.source || {}).kind || null, m }) : null;
  const pack = importer.rallyPack(m);
  return { match: { ...match, source: { key: m.key, kind: m.kind, files: m.files, ...(m.kind === 'xml' ? { times: F.timesOf(m) } : {}) } }, attacks, pack, got };
}
// The coach moved every tag by 12.5 s, and from set 3 on by 4 more, to line the film up.
const lined = (x) => ({ ...x, attacks: x.attacks.map((a) => ({ ...a, t: Math.round((a.t + 12.5 + (a.set >= 3 ? 4 : 0)) * 100) / 100 })) });
const TRUE = fixture.plan(VB, 'sample-m1').attacks.map((a) => a.t); // when each swing really was
const film = (i, set) => TRUE[i] + 12.5 + (set >= 3 ? 4 : 0);

test('a match knows which files it came from and which one is missing', () => {
  const only = bring(parse(dvw()));
  assert.deepEqual(F.missing(only.match, only.pack), ['xml']);
  assert.equal(F.of(only.match, only.pack).dvw.name, NAME + '.dvw');
  const both = bring(parse(dvw(), xml()));
  assert.deepEqual(F.missing(both.match, both.pack), []);
  const list = bring(parse(xml()));
  assert.deepEqual(F.missing(list.match, list.pack), ['dvw']);
  assert.deepEqual(F.missing({}, null), ['dvw', 'xml'], 'tagged by hand');
  // From before the app kept file names: the kind says one, and exact times give the other away.
  const early = (x) => ({ source: { key: 'no:1', kind: x.match.source.kind } });
  assert.deepEqual([F.missing(early(only), only.pack), F.missing(early(both), both.pack), F.missing(early(list), list.pack)], [['xml'], [], ['dvw']]);
  assert.deepEqual(F.of(early(both), both.pack), { dvw: {}, xml: {} });
});

test('the same file twice has the same mark, a corrected one does not', () => {
  const a = parse(dvw()).files.dvw.sum;
  assert.equal(a, parse(dvw()).files.dvw.sum);
  const other = dvw();
  other.text = other.text.replace('EH#', 'EH+');
  assert.notEqual(a, parse(other).files.dvw.sum);
});

test('an .xml added later makes the times exact and leaves lined-up film lined up', () => {
  const was = lined(bring(parse(dvw())));
  const kept = copy(was.pack);
  const got = F.addTimes(was.pack, was.attacks, parse(xml()));
  assert.equal(got.n, was.attacks.length);
  assert.deepEqual(was.pack, kept, 'the old touches are not changed');
  const now = new Map(got.put.map((a) => [a.id, a]));
  was.attacks.forEach((a, i) => assert.ok(Math.abs((now.get(a.id) || a).t - film(i, a.set)) < 0.02, `swing ${i}`));
  // Nothing but the time moves.
  for (const a of got.put) { const { t, ...rest } = a; const { t: _, ...old } = was.attacks.find((x) => x.id === a.id); assert.deepEqual(rest, old); }
  assert.deepEqual(F.missing(was.match, got.pack), []);
  assert.ok(VB.touches.setTimes(got.pack, was.attacks).size > 100 && !VB.touches.setTimes(was.pack, was.attacks).size, 'set speed starts to work');
});

test('an .xml with another clock still fits, and one of another match does not', () => {
  const was = lined(bring(parse(dvw())));
  const got = F.addTimes(was.pack, was.attacks, parse(xml({ shift: 1234 })));
  const now = new Map(got.put.map((a) => [a.id, a.t]));
  const off = was.attacks.map((a, i) => (now.get(a.id) ?? a.t) - film(i, a.set));
  assert.ok(Math.max(...off) - Math.min(...off) < 0.03 && Math.abs(mid(off)) <= 0.6, 'exact against each other, and within the half second a whole number leaves');
  const other = bring(parse(dvw({}, 'sample-m2')));
  assert.equal(F.addTimes(other.pack, other.attacks, parse(xml())), null);
  assert.ok(F.alike(was.attacks, other.attacks) < 0.2 && F.alike(was.attacks, parse(xml()).attacks) === 1);
});

test('a contact the coach set on the film, and a time they corrected, stay where they are', () => {
  const was = lined(bring(parse(dvw())));
  was.attacks[5].contactFix = 0.3;
  const spot = was.attacks[5].t + 0.3;
  const [ri, hi] = was.attacks[9].rally;
  was.pack.rallies[ri].hits[hi].mend = { t: was.pack.rallies[ri].hits[hi].t };
  const got = F.addTimes(was.pack, was.attacks, parse(xml()));
  const a = got.put.find((x) => x.id === was.attacks[5].id) || was.attacks[5];
  assert.ok(Math.abs(a.t + a.contactFix - spot) < 0.002);
  assert.ok(!got.put.some((x) => x.id === was.attacks[9].id));
});

test('a new .dvw keeps the exact times, the film, the ids and the traced runs', () => {
  const both = bring(parse(dvw(), xml()));
  const was = lined(both);
  was.attacks[7].path = [[0, -4], [1, -2], [2, -0.5]];
  was.attacks[7].steps = { hit: was.attacks[7].t };
  const m = parse(dvw());
  m.attacks.splice(3, 1); // the corrected file has one swing less
  const now = bring(m, was);
  assert.equal(now.got.n, was.attacks.length - 1);
  assert.deepEqual(now.got.gone, [was.attacks[3].id]);
  assert.ok(F.sharp(now.pack), 'exact times came over');
  const old = was.attacks.filter((_, i) => i !== 3);
  now.attacks.forEach((a, i) => { assert.equal(a.id, old[i].id); assert.ok(Math.abs(a.t - old[i].t) < 0.02, `swing ${i}: ${a.t} ${old[i].t}`); });
  const run = now.attacks.find((a) => a.id === was.attacks[7].id);
  assert.deepEqual([run.path.length, run.contact, run.steps.hit], [3, null, was.attacks[7].t]);
});

test('film that is one file for each set keeps each set where it was', () => {
  const both = bring(parse(dvw(), xml()));
  const start = {};
  both.attacks.forEach((a) => { if (!(a.set in start)) start[a.set] = a.t - 10 - a.set; });
  const was = { ...both, attacks: both.attacks.map((a) => ({ ...a, t: Math.round((a.t - start[a.set]) * 100) / 100, videoId: 'S' + a.set })) };
  const now = bring(parse(dvw()), was);
  now.attacks.forEach((a, i) => { assert.equal(a.videoId, 'S' + a.set); assert.ok(Math.abs(a.t - was.attacks[i].t) < 0.02); });
  const bare = { ...was, pack: bring(parse(dvw())).pack };
  bare.attacks = was.attacks.map((a, i) => ({ ...a, t: Math.floor(TRUE[i]) - Math.floor(start[a.set]) }));
  const got = F.addTimes(bare.pack, bare.attacks, parse(xml()));
  for (const a of got.put) { const i = bare.attacks.findIndex((x) => x.id === a.id); assert.ok(Math.abs(a.t - (TRUE[i] - Math.floor(start[a.set]))) < 0.02); }
});

test('a .dvw from another cut of the film lands on the film as it was lined up', () => {
  const was = lined(bring(parse(dvw(), xml())));
  const now = bring(parse(dvw({ shift: 4000 })), was);
  const off = now.attacks.map((a, i) => a.t - was.attacks[i].t);
  assert.ok(Math.max(...off.map(Math.abs)) <= 1.1 && Math.abs(mid(off)) <= 0.6, `${Math.min(...off)} to ${Math.max(...off)}`);
});

test('swings that only the new file has take a new id and go where their neighbours are', () => {
  const m = parse(dvw(), xml());
  const gone = m.attacks.splice(20, 1)[0];
  const was = lined(bring(m));
  const now = bring(parse(dvw(), xml()), was);
  const extra = now.attacks[20];
  assert.equal(now.attacks.length, was.attacks.length + 1);
  assert.ok(!was.attacks.some((a) => a.id === extra.id));
  assert.equal(new Set(now.attacks.map((a) => a.id)).size, now.attacks.length);
  assert.ok(Math.abs(extra.t - film(20, gone.set)) < 0.02);
});

test('a .dvw added to a match from its .xml brings every touch and keeps exact times', () => {
  const was = lined(bring(parse(xml())));
  assert.equal(was.pack, null);
  const now = bring(parse(dvw()), was);
  assert.ok(now.pack.rallies.length > 50 && F.sharp(now.pack));
  assert.deepEqual(F.missing({ source: { kind: 'dvw', files: {} } }, now.pack), []);
  now.attacks.forEach((a, i) => { assert.equal(a.id, was.attacks[i].id); assert.ok(Math.abs(a.t - film(i, a.set)) < 0.02); });
  // From an older version, which kept no times of the other touches: the attacks still have theirs, the .xml is asked for again.
  const early = { ...was, match: { ...was.match, source: { key: was.match.source.key, kind: 'xml' } } };
  const then = bring(parse(dvw()), early);
  then.attacks.forEach((a, i) => assert.ok(Math.abs(a.t - film(i, a.set)) < 0.02));
  assert.deepEqual(F.missing({ source: { kind: 'dvw', files: { dvw: {} } } }, then.pack), ['xml']);
});

test('swings the coach tagged become the file’s, with their run and their place on the film', () => {
  const full = bring(parse(dvw(), xml()));
  // Every third swing tagged by hand, some a little late, on film that starts 40 s earlier.
  const own = full.attacks.filter((_, i) => i % 3 === 0).map((a, i) => { const { src, rally, ...b } = copy(a); return { ...b, id: 'own' + i, t: a.t + 40 + (i % 4) * 0.1, path: i === 2 ? [[0, -4], [1, -1]] : [] }; });
  own.push({ ...own[0], id: 'mine', num: '99' }); // one the file does not have
  const was = { match: { id: 'M', videos: [{ id: 'V' }], bestOf: 5 }, attacks: own, pack: null };
  const now = bring(parse(dvw(), xml()), was);
  assert.equal(now.got.own, own.length - 1);
  assert.deepEqual(now.got.gone, []);
  const ids = new Map(now.attacks.map((a) => [a.id, a]));
  assert.ok(!ids.has('mine') && ids.get('own2').path.length === 2);
  now.attacks.forEach((a, i) => assert.ok(Math.abs(a.t - TRUE[i] - 40.15) < 0.2, `swing ${i}: ${a.t - TRUE[i]}`));
});

test('which end team 1 started on is read back, and a match can be turned around', () => {
  const m = parse(dvw());
  for (const side of ['near', 'far', 'left', 'right']) {
    const list = importer.build(m, { match: { id: 'M', videos: [{ id: 'V' }] }, types: types(m), pass: PASS, side, lanes: {} });
    assert.equal(F.sideOf(list, m.bestOf), side);
  }
  assert.equal(F.sideOf([], 5), null);
  const a = bring(parse(dvw())).attacks[0];
  const b = F.swapped(a);
  assert.deepEqual([b.team !== a.team, b.scoreA, b.scoreB, b.rot], [true, a.scoreB, a.scoreA, a.rot]);
  assert.deepEqual(F.swapped(b), a);
});
