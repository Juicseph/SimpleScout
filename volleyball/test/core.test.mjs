// Run with: node --test volleyball/test/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['const', 'geometry', 'rally', 'stats', 'importer', 'touches', 'points', 'defense', 'season', 'flight', 'lens', 'chart', 'matchup', 'tone', 'forecast', 'plays', 'check']) require(`../js/core/${f}.js`);
require('../sample/sample-data.js');
const { VB } = globalThis;
const { geo, rally, stats } = VB;

const match = { id: 'm', teamA: 'A', teamB: 'B', bestOf: 5, videos: [] };
let n = 0;
const attack = (o) => ({ id: 'a' + ++n, matchId: 'm', fileIx: 0, t: n, team: 'A', set: 1, scoreA: 0, scoreB: 0, rot: 1, pass: 3, num: '7', type: 'Go', shot: 'line', result: 'dug', path: [[0, -4], [1, -1]], land: [1, 7], ...o });
const rows = (list) => list.map((o) => stats.enrich(attack(o), match, globalThis.VB.DEFAULT_SET_TYPES));

test('efficiency counts blocks as errors and ignores attacks without a result', () => {
  const s = stats.summary(rows([{ result: 'kill' }, { result: 'kill' }, { result: 'kill' }, { result: 'error' }, { result: 'blocked' }, { result: 'dug' }, { result: 'dug' }, { result: 'dug' }, { result: null }]));
  assert.equal(s.ta, 8);
  assert.equal(s.killPct, 3 / 8);
  assert.equal(s.eff, 1 / 8);
  assert.equal(stats.eff(s.eff), '.125');
  assert.equal(stats.eff(-0.25), '−.250');
  assert.equal(stats.eff(1), '1.000');
  assert.equal(stats.eff(null), '–');
});

test('zones are numbered from the defenders side', () => {
  // Attacker hitting from the left: straight ahead and deep is the defense's zone 1.
  assert.equal(geo.landingZone([1, 8]), 1);
  assert.equal(geo.landingZone([8, 8]), 5);
  assert.equal(geo.landingZone([4.5, 8]), 6);
  assert.equal(geo.landingZone([1, 1]), 2);
  assert.equal(geo.landingZone([8, 1]), 4);
  assert.equal(geo.landingZone([1, 4]), 9);
  assert.equal(geo.landingZone([1, 4], 6), 1);
  assert.equal(geo.landingZone([1, 2.9], 6), 2);
  assert.equal(geo.landingZone([9.2, 5]), 'out');
  assert.equal(geo.landingZone([4, 9.4]), 'out');
  assert.equal(geo.landingZone([4, -1]), 'net');
  assert.equal(geo.landingZone([9, 9]), 5);
});

test('screen and court coordinates round-trip for every camera side', () => {
  for (const dir of ['up', 'down', 'left', 'right']) {
    const p = [2.25, -3.5];
    assert.deepEqual(geo.fromScreen(dir, geo.toScreen(dir, p)), p, dir);
  }
  // Far team on end line film: their left is the right of the screen.
  assert.ok(geo.toScreen('down', [0, -1])[0] > geo.toScreen('down', [9, -1])[0]);
  // Team on the left attacking right: their left is the top of the screen.
  assert.ok(geo.toScreen('right', [0, -1])[1] < geo.toScreen('right', [9, -1])[1]);
});

test('side-outs rotate the team that wins the serve, and only them', () => {
  let c = { ...rally.freshCtx('end'), serve: 'B', rotA: 1, rotB: 4 };
  c = rally.point(c, 'A');
  assert.deepEqual([c.a, c.rotA, c.rotB, c.serve], [1, 6, 4, 'A']);
  c = rally.point(c, 'A');
  assert.deepEqual([c.a, c.rotA, c.rotB, c.serve], [2, 6, 4, 'A']);
  c = rally.point(c, 'B');
  assert.deepEqual([c.b, c.rotA, c.rotB, c.serve], [1, 6, 3, 'B']);
  // Six side-outs bring the setter back to where they started.
  let r = 1;
  for (let i = 0; i < 6; i++) r = rally.NEXT_ROT[r];
  assert.equal(r, 1);
});

test('the score follows each result', () => {
  const c = { ...rally.freshCtx('end'), serve: 'B', team: 'A' };
  assert.equal(rally.afterAttack(c, { team: 'A', result: 'kill' }, 'both').a, 1);
  assert.equal(rally.afterAttack(c, { team: 'A', result: 'blocked' }, 'both').b, 1);
  const dug = rally.afterAttack(c, { team: 'A', result: 'dug' }, 'both');
  assert.deepEqual([dug.a, dug.b, dug.team], [0, 0, 'B']);
  assert.equal(rally.afterAttack(c, { team: 'A', result: 'dug' }, 'A').team, 'A');
});

test('teams switch sides between sets', () => {
  const c = rally.freshCtx('end');
  assert.equal(rally.sideOf(c, 'A'), 'near');
  assert.equal(rally.sideOf(rally.nextSet(c), 'A'), 'far');
  assert.equal(rally.sideOf(rally.freshCtx('side'), 'B'), 'right');
});

test('late in a deciding set starts at 10', () => {
  const [a, b, c] = rows([{ set: 5, scoreA: 10, scoreB: 7 }, { set: 1, scoreA: 10, scoreB: 7 }, { set: 1, scoreA: 14, scoreB: 20 }]);
  assert.deepEqual([a.stage, b.stage, c.stage], ['late', 'middle', 'late']);
  assert.equal(c.margin, -6);
});

test('a planted habit is found, and an even split is not', () => {
  const list = [];
  for (let i = 0; i < 20; i++) list.push({ type: 'Go', shot: i < 16 ? 'line' : 'cross' });
  for (let i = 0; i < 20; i++) list.push({ type: '4', shot: i < 4 ? 'line' : 'cross' });
  for (let i = 0; i < 20; i++) list.push({ num: '9', type: '1', shot: i % 2 ? 'line' : 'cross' });
  const t = stats.attackerTells(rows(list), '7', '#7');
  const go = t.find((x) => x.condId === 'type:Go');
  assert.deepEqual([go.outcome, go.k, go.n, go.base], ['hits line', 16, 20, 0.2]);
  assert.equal(stats.attackerTells(rows(list), '9', '#9').length, 0);
});

test('going back to an attacker looks at the next swing in the same set', () => {
  const g = stats.goBack(rows([{ num: '7', result: 'kill' }, { num: '7', result: 'dug' }, { num: '9', result: 'error' }, { num: '9', set: 2, result: 'kill' }]));
  assert.deepEqual(g.kill.map((x) => x.same), [true]);
  assert.deepEqual(g.dug.map((x) => x.same), [false]);
  assert.equal(g.miss.length, 0);
});

test('a freehand run keeps its ends and drops the wobble', () => {
  const drag = Array.from({ length: 60 }, (_, i) => [i / 20 + Math.sin(i) * 0.03, -4 + i / 20]);
  const s = geo.simplify(drag);
  assert.ok(s.length <= 4);
  assert.deepEqual([s[0], s.at(-1)], [drag[0], drag.at(-1)]);
  const mean = geo.meanPath([[[0, 0], [2, 0]], [[0, 2], [2, 2]]], 3);
  assert.deepEqual(mean, [[0, 1], [1, 1], [2, 1]]);
});

/* ---------- first ball, setters ---------- */
test('first ball is the receiving team\'s first attack of the rally', () => {
  const a = (id, team, scoreA, serve, more) => ({ id, team, set: 1, scoreA, scoreB: 0, serve, videoId: 'v', ...more });
  const list = [a('1', 'A', 0, 'B'), a('2', 'B', 0, 'B'), a('3', 'A', 0, 'B'), a('4', 'A', 1, 'A'), a('5', 'B', 2, 'A'), a('6', 'B', 2, 'A'),
    a('7', 'B', 2, 'A', { videoId: 'w' }), a('8', 'B', 3, null), a('9', 'A', 4, 'B', { phase: 'trans' })];
  const p = stats.phases(list);
  assert.deepEqual(list.map((x) => p.get(x.id)), ['first', 'trans', 'trans', 'trans', 'first', 'trans', 'first', null, 'trans']);
});

test('a 6-2 sets from the back row in every rotation', () => {
  const off = { sys: '62', s: ['3', '16'] };
  assert.deepEqual([1, 6, 5, 4, 3, 2].map((r) => rally.setterFor(off, r)), ['3', '3', '3', '16', '16', '16'].map((num) => ({ num, row: 'B' })));
  assert.deepEqual([1, 4].map((r) => rally.setterFor({ sys: '51', s: ['3'] }, r)), [{ num: '3', row: 'B' }, { num: '3', row: 'F' }]);
  assert.deepEqual(rally.setterFor(null, 2), { num: null, row: 'F' });
});

test('hard hits with no direction do not turn into an off-speed tell', () => {
  const list = [];
  for (let i = 0; i < 20; i++) list.push({ num: '5', type: '1', shot: i < 5 ? 'tip' : 'hard' });
  for (let i = 0; i < 40; i++) list.push({ num: '7', type: 'Go', shot: ['line', 'cross', 'cross', 'tip'][i % 4] });
  assert.equal(stats.attackerTells(rows(list), '5', '#5').filter((t) => /off-speed|hard/.test(t.outcome)).length, 0);
});

/* ---------- stats files ---------- */
const { default: fixture } = await import('./fixture.cjs');
const { importer } = VB;
const passMap = Object.fromEntries(importer.PASS_GRADES.map((g) => [g.id, g.pass]));
function bring(files, id = 'm') {
  const m = importer.parse(files);
  const lanes = Object.fromEntries([...VB.DEFAULT_SET_TYPES, ...importer.EXTRA_TYPES].map((t) => [t.id, t.lane]));
  return { m, list: importer.build(m, { match: { id, videos: [{ id: 'v' }] }, types: Object.fromEntries(m.codes.map((c) => [c.key, c.type])), pass: passMap, side: 'near', lanes }) };
}
const near = (p, q, d) => Math.abs(p[0] - q[0]) <= d && Math.abs(p[1] - q[1]) <= d;
const BASE = '2026-10-17_900001_MADE-UP';

test('a .dvw comes in with the tags it went out with', () => {
  const want = fixture.plan(VB, 'sample-m1').attacks;
  const { m, list } = bring([{ name: BASE + '.dvw', text: fixture.dvw(VB, 'sample-m1') }]);
  assert.deepEqual([m.date, m.key, m.bestOf, m.final, m.timed, m.teams.A.name], ['2026-10-17', 'no:900001', 3, [11, 15], true, 'Ridgeline University']);
  assert.equal(list.length, want.length);
  const phase = stats.phases(want);
  list.forEach((a, i) => {
    const w = want[i];
    for (const k of ['team', 'set', 'scoreA', 'scoreB', 'rotA', 'rotB', 'rot', 'serve', 'num', 'pass', 'type', 'result']) assert.equal(a[k], w[k], `${i} ${k}`);
    // Teams switch ends at 8 in the deciding set. The sample films do not bother.
    const late = w.set === 3 && Math.max(w.scoreA, w.scoreB) >= 8;
    assert.equal(a.from, late ? rally.flipSide(w.from) : w.from, `${i} from`);
    assert.equal(a.phase, phase.get(w.id), `${i} phase`);
    assert.equal(a.setter, w.setter, `${i} setter row`);
    assert.equal(a.setterNo, w.type === 'Dump' ? null : w.setterNo);
    assert.ok(a.t === Math.floor(w.t) && a.path.length === 0 && near(a.contact, w.path.at(-1), 0.2), `${i} contact`);
    if (['tip', 'roll', 'tool'].includes(w.shot) && !(w.shot === 'tool' && w.result !== 'kill')) assert.equal(a.shot, w.shot, `${i} shot`);
    else assert.ok(['line', 'cross', 'hard'].includes(a.shot), `${i} ${a.shot}`);
    if (w.result === 'blocked') assert.ok(a.land === null && a.touch);
    else assert.ok(near(a.land, fixture.onGrid(w.land), 0.2) || (w.result === 'error' && w.land[1] < 0.8 && a.land[1] === -0.1), `${i} landing ${a.land} ${w.land}`);
  });
});

test('an .xml rebuilds the score and turns its rotation numbers into zones', () => {
  const want = fixture.plan(VB, 'sample-m1').attacks;
  const { m, list } = bring([{ name: BASE + '.xml', text: fixture.xml(VB, 'sample-m1') }]);
  assert.deepEqual([m.key, m.teams.A.name, m.final], ['no:900001', 'Ridgeline & Co', [11, 15]]);
  assert.equal(list.length, want.length);
  list.forEach((a, i) => {
    const w = want[i];
    for (const k of ['team', 'set', 'scoreA', 'scoreB', 'rot', 'serve', 'num', 'pass', 'result']) assert.equal(a[k], w[k], `${i} ${k}`);
    assert.ok(Math.abs(a.t - w.t) < 0.011 && near(a.contact, w.path.at(-1), 1.8), `${i} contact`);
    if (w.shot === 'tool' || w.result === 'blocked') assert.equal(a.land, null);
  });
});

test('both files together keep the .dvw detail and take the .xml times', () => {
  const pair = (x) => [{ name: BASE + '.dvw', text: fixture.dvw(VB, 'sample-m1') }, { name: BASE + '.xml', text: x }];
  const { m, list } = bring(pair(fixture.xml(VB, 'sample-m1')));
  const want = fixture.plan(VB, 'sample-m1').attacks;
  assert.equal(m.sharpened, want.length);
  assert.ok(list.every((a, i) => Math.abs(a.t - want[i].t) < 0.011 && a.type === want[i].type));
  // A clip list made from another cut of the film has another clock. The plays say how far apart they are.
  const later = importer.parse(pair(fixture.xml(VB, 'sample-m1', { shift: 300 })));
  assert.ok(Math.abs(later.gap - 300) <= 1 && later.sharpened === want.length);
  const off = later.attacks.map((a, i) => a.t - want[i].t);
  assert.ok(Math.max(...off) - Math.min(...off) < 0.02, 'exact against each other');
  assert.throws(() => importer.parse([{ name: BASE + '.dvw', text: fixture.dvw(VB, 'sample-m2') }, { name: BASE + '.xml', text: fixture.xml(VB, 'sample-m1') }]), /different matches/);
});

test('a 6-2 is read from the line-up, not the rotation number', () => {
  const { m, list } = bring([{ name: BASE + '.dvw', text: fixture.dvw(VB, 'sample-m1', { sixTwo: true }) }]);
  assert.deepEqual(m.teams.B.offense, { sys: '62', s: ['3', '16'] });
  assert.equal(m.teams.A.offense.sys, '51');
  assert.ok(list.filter((a) => a.team === 'B').every((a) => a.setter === 'B'));
  assert.ok(list.some((a) => a.team === 'A' && a.setter === 'F'));
});

test('files it cannot read are refused with a reason', () => {
  assert.throws(() => importer.parse([{ name: 'x.dvw', text: 'hello' }]), /not a complete DataVolley file/);
  assert.throws(() => importer.parse([{ name: 'x.xml', text: '<file><ALL_INSTANCES></ALL_INSTANCES></file>' }]), /not a VolleyMetrics clip list/);
  assert.throws(() => importer.parse([{ name: 'a.dvw', text: '' }, { name: 'b.dvw', text: '' }]), /one match at a time/i);
  assert.equal(importer.decode(new Uint8Array([0x4e, 0xfa, 0xf1])), 'Núñ'.slice(0, 3));
});

test('a .dvw brings every touch, tied to its attack', () => {
  const { m, list } = bring([{ name: BASE + '.dvw', text: fixture.dvw(VB, 'sample-m1') }]);
  const { teams, rallies } = importer.rallyPack(m);
  assert.equal(rallies.length, fixture.plan(VB, 'sample-m1').rallies.length);
  assert.ok(rallies.every((r) => r.hits[0].skill === 'S' && r.hits[0].team === r.serve && r.six.A.length === 6 && r.six.B.length === 6 && r.won));
  for (const a of list) {
    const r = rallies[a.rally[0]];
    const h = r.hits[a.rally[1]];
    assert.deepEqual([h.skill, h.team, h.num, r.set, r.a, r.b], ['A', a.team, a.num, a.set, a.scoreA, a.scoreB]);
  }
  assert.deepEqual([teams.A.setters, teams.A.players[8].libero, teams.A.players[4].pos], [['4'], true, 'S']);
  // Whole seconds only, so nothing may claim to be exact.
  assert.ok(rallies.every((r) => r.hits.every((h) => !h.exact)));
});

test('touches coded by zone sit in that zone and are marked rough', () => {
  const { m } = bring([{ name: BASE + '.dvw', text: fixture.dvw(VB, 'sample-m1') }]);
  const hits = m.rallies.flatMap((r) => r.hits);
  const serve = hits.find((h) => h.skill === 'S');
  assert.deepEqual([serve.at, serve.to, serve.rough], [[4.5, -9.4], [2.25, 6.75], true]); // from 6, to 1C
  assert.ok(hits.filter((h) => h.skill === 'E').every((h) => h.rough && h.at[1] < 0));
  assert.ok(hits.filter((h) => h.skill === 'A').every((h) => !h.rough && h.at));
});

test('set times are exact only when the .xml has them', () => {
  const pair = [{ name: BASE + '.dvw', text: fixture.dvw(VB, 'sample-m1') }, { name: BASE + '.xml', text: fixture.xml(VB, 'sample-m1') }];
  const { m } = bring(pair);
  let sets = 0;
  for (const r of m.rallies) r.hits.forEach((h, i) => {
    const next = r.hits[i + 1];
    if (h.skill !== 'E' || !next || next.skill !== 'A') return;
    sets++;
    assert.ok(h.exact && next.exact && Math.abs(next.t - h.t - 1) < 0.02, `${next.t - h.t}`); // the fixture sets one second before contact
  });
  assert.ok(sets > 100);
  const alone = bring([pair[1]]);
  assert.equal(importer.rallyPack(alone.m), null);
  assert.ok(alone.list.every((a) => !a.rally));
});

test('the sample match has rallies that agree with its attacks', () => {
  const S = VB.SAMPLE;
  for (const a of S.attacks) {
    const r = S.rallies[a.matchId].rallies[a.rally[0]];
    const h = r.hits[a.rally[1]];
    assert.deepEqual([h.skill, h.team, h.num, h.t, r.set, r.a, r.b], ['A', a.team, a.num, a.t, a.set, a.scoreA, a.scoreB]);
  }
});

/* Serves, passes, blocks, digs and set times */
const { touches } = VB;
const H = (skill, team, num, grade, o = {}) => ({ skill, team, num, grade, tempo: 'M', t: 100, at: null, to: null, ...o });
const duel = (won, hits) => ({ set: 1, a: 3, b: 4, serve: hits[0].team, rotA: 2, rotB: 5, six: { A: [], B: [] }, won, hits });
const PACK = {
  rallies: [
    // An attack stuffed at first, covered, then hit again for a kill nobody touches.
    duel('B', [H('S', 'A', '1', '-', { to: [7, 8] }), H('R', 'B', '9', '+', { to: [7, 8], t: 101 }), H('E', 'B', '5', '#', { t: 102, exact: true }), H('A', 'B', '8', '-', { t: 103.2, exact: true, blockers: 2 }), H('B', 'A', '3', '/', { t: 103.3 }), H('D', 'B', '9', '+', { t: 104, to: [2, -1] }), H('E', 'B', '5', '#', { t: 105 }), H('A', 'B', '8', '#', { t: 106, exact: true })]),
    duel('A', [H('S', 'A', '1', '#', { to: [1, 8], tempo: 'Q' }), H('R', 'B', '9', '=', { to: [1, 8] })]),
    duel('B', [H('S', 'A', '1', '=', { tempo: 'T' })]),
    duel('B', [H('S', 'B', '7', '-', { to: [4, 8] }), H('R', 'A', '2', '#', { to: [4, 8] }), H('E', 'A', '4', '#', { t: 200, exact: true }), H('A', 'A', '6', '-', { t: 200.6, exact: true }), H('D', 'B', '9', '#', { to: [5, 6] }), H('A', 'B', '8', '#', { t: 203 }), H('B', 'A', '3', '=', { t: 203.1 })]),
  ],
};
const M3 = { id: 'mm', teamA: 'us', teamB: 'them', bestOf: 5, videos: [] };
const hitsOf = (ri, hi) => { const h = PACK.rallies[ri].hits[hi]; return { id: `x${ri}-${hi}`, matchId: 'mm', fileIx: ri, videoId: 'v', t: h.t + 10, team: h.team, num: h.num, set: 1, scoreA: 3, scoreB: 4, rally: [ri, hi], path: [[0, -4], [1, -1]], land: [2, 7], result: h.grade === '#' ? 'kill' : 'dug' }; };
const LINKED = [hitsOf(0, 3), hitsOf(0, 7), hitsOf(3, 3), hitsOf(3, 5)];
const ALL = touches.list(M3, PACK, LINKED);

test('every touch gets a film time from the attacks beside it', () => {
  assert.equal(ALL.length, 18);
  assert.deepEqual(ALL.slice(0, 2).map((r) => [r.kind, r.teamId, r.num, r.a.t, r.a.videoId, r.a.attackId]), [['S', 'us', '1', 110, 'v', 'x0-3'], ['R', 'them', '9', 111, 'v', 'x0-3']]);
  assert.equal(ALL.find((r) => r.ri === 2).a.t, 110); // a serve error has no attack of its own, so it borrows the last one's timing
  assert.deepEqual([ALL[0].own, ALL[0].opp, ALL[0].won, ALL[1].won], [3, 4, false, true]);
  assert.deepEqual(touches.list(M3, null, LINKED), []);
});

test('serves carry the pass they caused', () => {
  const s = touches.serves(ALL);
  assert.deepEqual(s.map((r) => [r.num, r.type, r.ace, r.err, r.pass, r.passer, r.zone]), [['1', 'Jump float', false, false, 2, '9', 5], ['1', 'Jump topspin', true, false, 0, '9', 1], ['1', 'Float', false, true, null, null, null], ['7', 'Jump float', false, false, 3, '2', 6]]);
  assert.equal(touches.passAvg(s), 5 / 3);
});

test('passes sit on the passer’s own court and know what came of them', () => {
  const p = touches.passes(ALL);
  assert.deepEqual(p.map((r) => [r.num, r.pass, r.spot, r.zone, r.swing, r.kill]), [['9', 2, [2, -8], 5, true, false], ['9', 0, [8, -8], 1, false, false], ['2', 3, [5, -8], 6, true, false]]);
});

test('block touches are named by what happened next', () => {
  assert.deepEqual(touches.blocks(ALL).map((r) => [r.num, r.fate]), [['3', 'covered'], ['3', 'beaten']]);
  const d = touches.digs(ALL);
  assert.deepEqual(d.map((r) => [r.num, r.cover, r.up]), [['9', true, true], ['9', false, true]]);
  assert.equal(touches.say(d[0]), '#9 · covered');
});

test('attacks are sorted by what the defense did with them', () => {
  const f = touches.defended(stats.enrichAll(LINKED, M3, VB.DEFAULT_SET_TYPES), () => PACK);
  assert.deepEqual(f.map((r) => [r.fate, r.touched, r.digger, r.clean]), [['kept', true, null, false], ['clean', false, null, true], ['kept', false, '9', false], ['late', true, null, false]]);
});

test('a first-ball swing knows who passed the serve', () => {
  // The swing after the covered block (x0-7) and the answer from the other side (x3-5) are not first ball.
  assert.deepEqual([...touches.passers(PACK, LINKED)], [['x0-3', '9'], ['x3-3', '2']]);
  assert.equal(touches.passers(null, LINKED).size, 0);
});

test('a season marks a match only when luck does not explain it', () => {
  const Q = VB.season;
  const k = { ...Q.METRICS.find((q) => q.key === 'miss'), rows: (d) => d.rows, val: (v) => v };
  const night = (yes, n) => ({ m: { id: `${yes}/${n}` }, rows: Array.from({ length: n }, (_, i) => (i < yes ? 1 : 0)) });
  const even = Q.track(k, [night(10, 100), night(12, 100), night(8, 100), night(14, 100)], null, 10);
  assert.deepEqual(even.list.map((x) => x.out), [0, 0, 0, 0]);
  assert.ok(Math.abs(even.mean - 0.11) < 1e-9);
  const bad = Q.track(k, [night(10, 100), night(10, 100), night(10, 100), night(35, 100)], null, 10);
  assert.deepEqual(bad.list.map((x) => [x.out, x.good]), [[0, null], [0, null], [0, null], [1, false]]); // more misses is worse
  // Few serves, or fewer than three matches: shown, never marked.
  assert.equal(Q.track(k, [night(10, 100), night(10, 100), night(10, 100), night(5, 5)], null, 10).list[3].out, 0);
  assert.equal(Q.track(k, [night(10, 100), night(50, 100)], null, 10).ranges, false);
  // Gaps stay gaps.
  assert.deepEqual(Q.track(k, [night(1, 20), night(0, 0), night(2, 20)], null, 10).list.map((x) => x.i), [0, 2]);
  assert.equal(Q.track(k, [night(0, 0)], null, 10), null);
});

test('season numbers match the other pages', () => {
  const m = VB.SAMPLE.matches[0];
  const raw = VB.SAMPLE.attacks.filter((a) => a.matchId === m.id);
  const rows = VB.stats.enrichAll(raw, m, VB.DEFAULT_SET_TYPES);
  const d = VB.season.read(m, rows, VB.SAMPLE.rallies[m.id], raw, m.teamA);
  const of = (key, num = null) => VB.season.track(VB.season.METRICS.find((q) => q.key === key), [d], num, 10);
  const own = rows.filter((r) => r.teamId === m.teamA);
  const P = VB.points.summary(d.points);
  assert.ok(Math.abs(of('hit').mean - VB.stats.summary(own).eff) < 1e-9);
  assert.ok(Math.abs(of('first').mean - VB.stats.summary(own.filter((r) => r.phase === 'first')).killPct) < 1e-9);
  assert.ok(Math.abs(of('side').mean - P.sideOut) < 1e-9 && Math.abs(of('score').mean - P.scoring) < 1e-9);
  assert.ok(Math.abs(of('pass').mean - VB.touches.passAvg(d.passes)) < 1e-9);
  assert.ok(Math.abs(of('hit', own[0].num).mean - VB.stats.summary(own.filter((r) => r.num === own[0].num)).eff) < 1e-9);
  // A match from .xml or tagged by hand has swings and nothing else.
  const plain = VB.season.read(m, rows, null, raw, m.teamA);
  assert.equal(VB.season.track(VB.season.METRICS[0], [plain], null, 10), null);
  assert.equal(plain.sets, null);
});

test('the film clock knows which rally is on, and does not switch while one is ending', () => {
  const m = VB.SAMPLE.matches[0];
  const c = VB.touches.clock(m, VB.SAMPLE.rallies[m.id], VB.SAMPLE.attacks.filter((a) => a.matchId === m.id));
  assert.equal(c.length, VB.SAMPLE.rallies[m.id].rallies.length);
  c.forEach((r, i) => {
    assert.ok(r.on < r.from && r.from <= r.to);
    if (i && c[i - 1].videoId === r.videoId) assert.ok(r.on > c[i - 1].to, `rally ${i} comes on during the one before`);
  });
});

test('a defense is measured against real landing spots', () => {
  const D = VB.defense;
  const at = (land, o = {}) => ({ id: String(land), m: { id: 'm' }, num: '4', shot: 'cross', result: 'kill', ...o, a: { contact: [1, -0.8], land, rally: null, ...o.a } });
  const { list, left } = D.swings([at([1, 7]), at([7, 3], { result: 'dug' }), at([1, 7], { result: 'error' }), at([4, 11]), at([4, -1]), at(null, { a: { land: null } })].map((r) => r), () => null);
  assert.deepEqual([list.length, left], [2, { missed: 1, touched: 1, noSpot: 2 }]);
  // Seen from the defenders' side, a ball down the hitter's own line lands on their right.
  assert.deepEqual(list.map((s) => [s.lane, s.to]), [['left', [8, -7]], ['left', [2, -3]]]);
  const per = D.SETUPS[0].lanes;
  const r = D.test(list, per);
  assert.deepEqual(r.all.map((x) => [x.slot, Math.round(x.d * 100) / 100, x.band]), [['RB', 1, 'near'], ['L', 0.61, 'near']]);
  const pulled = D.copy(per);
  pulled.left.RB = [8, -5];
  assert.equal(D.test(list, pulled).all[0].band, 'step');
  assert.equal(per.left.RB[1], -6);
});

test('setups mirror from side to side, and blockers follow the hitter', () => {
  const D = VB.defense;
  for (const s of D.SETUPS) {
    assert.ok(D.valid(s), s.name);
    for (const [k, m] of [['L', 'R'], ['LB', 'RB'], ['MB', 'MB']]) assert.deepEqual([9 - s.lanes.left[k][0], s.lanes.left[k][1]].map((v) => Math.round(v * 100) / 100), s.lanes.right[m]);
  }
  const swing = { from: [7.2, 0.8], to: [2, -6], lane: 'left' };
  const spots = D.spotsFor(swing, D.SETUPS[0].lanes);
  assert.ok(Math.abs(spots.R[0] - 7.2) < 1e-9);
  assert.deepEqual(spots.RB, [8.1, -6]);
  assert.ok(Math.abs(D.drawn(swing, spots.R)[0] - 8) < 1e-9);
  assert.ok(!D.valid({ id: 'x', name: 'x', lanes: { left: {}, middle: {}, right: {} } }));
});

test('rallies become points for one team, with how each ended', () => {
  const P = VB.points;
  const us = P.list(ALL, 'us');
  assert.deepEqual(us.map((r) => [r.ri, r.serving, r.won, r.end, r.first]), [[0, true, false, 'lost-kill', false], [1, true, true, 'won-ace', false], [2, true, false, 'lost-error', false], [3, false, false, 'lost-kill', false]]);
  assert.deepEqual(P.list(ALL, 'them').map((r) => r.end), ['won-kill', 'lost-ace', 'won-error', 'won-kill']);
  const q = P.summary(P.list(ALL, 'them'));
  assert.deepEqual([q.sideOut, q.scoring, q.won, q.lost, q.net], [2 / 3, 1, 3, 1, 2]);
  assert.deepEqual(P.list(ALL, 'nobody'), []);
});

test('runs given up are points in a row in one set', () => {
  const row = (won, set = 1, own = 0, opp = 0) => ({ won, set, own, opp, rot: 4, m: M3 });
  const pts = [row(true), row(false, 1, 5, 2), row(false), row(false), row(true), row(false), row(false), row(false, 2, 0, 0), row(false, 2), row(false, 2), row(false, 2)];
  assert.deepEqual(VB.points.runs(pts).map((r) => [r.rows.length, r.set, r.from, r.to]), [[4, 2, [0, 0], [0, 4]], [3, 1, [5, 2], [5, 5]]]);
  assert.deepEqual(VB.points.lineup([{ six: ['1', '2', '3', '4', '5', '6'] }, { six: [] }]), { six: ['1', '2', '3', '4', '5', '6'], n: 1, of: 2, count: 1 });
});

test('set times need both ends timed exactly', () => {
  assert.deepEqual([...touches.setTimes(PACK, LINKED)], [['x0-3', 1.2], ['x3-3', 0.6]]);
  const { mid, quick, slow } = touches.halves([1, 2, 3, 4, 5].map((sec) => ({ sec })));
  assert.deepEqual([mid, quick.length, slow.length], [3, 3, 2]);
  assert.equal(touches.quantile([], 0.5), null);
});

test('a coach’s 3D spots and drawings survive a newer copy of the file', () => {
  const rally = (o = {}) => ({ set: 1, a: 2, b: 3, hits: [{ skill: 'S', team: 'A', num: '1' }, { skill: 'R', team: 'B', num: '9' }], ...o });
  const old = { rallies: [rally({ fix: [{ who: 'A2', i: 1, dt: 0, x: 2, y: -4 }, { who: 'A2', i: 5, dt: 0, x: 2, y: -4 }], ink: [{ id: 'n', i: 0, dt: 0.5, marks: [] }] }), rally({ a: 9, fix: [{ who: 'A2', i: 0, dt: 0, x: 1, y: -1 }] })] };
  const next = importer.carry({ rallies: [rally({ a: 1 }), rally()] }, old);
  assert.equal(next.rallies[0].fix, undefined);
  assert.deepEqual([next.rallies[1].fix.length, next.rallies[1].fix[0].i, next.rallies[1].ink.length], [1, 1, 1]);
  assert.equal(importer.carry(null, old), null);
});

/* ---------- charting by hand ---------- */
const { chart, lens, flight } = VB;
const SAMPLE = VB.SAMPLE;
const FACE = (p) => [p[0], p[1]];
// Chart a match again from its file: only what a coach would press, and nothing the app should work out itself.
function recharted(match, pack, skip = () => false) {
  const teams = { A: SAMPLE.teams.find((t) => t.id === match.teamA), B: SAMPLE.teams.find((t) => t.id === match.teamB) };
  const offOf = (t) => ({ sys: '51', s: pack.teams[t].setters });
  const mine = chart.emptyPack();
  let ctx = null;
  pack.rallies.forEach((R, i) => {
    if (!ctx || ctx.set !== R.set) ctx = { set: R.set, a: R.a, b: R.b, serve: R.serve, rotA: R.rotA, rotB: R.rotB, six: { A: R.six.A.slice(), B: R.six.B.slice() }, aSide: 'near' };
    // Subs come from the coach. Everything else has to follow from the rallies before.
    for (const t of ['A', 'B']) if (ctx.six[t].join() !== R.six[t].join() && ctx.six[t].filter((n) => !R.six[t].includes(n)).length) ctx.six[t] = R.six[t].slice();
    const r = chart.open(ctx, { id: 'v', ix: 0 }, 'r' + i);
    assert.deepEqual([r.set, r.a, r.b, r.serve, r.rotA, r.rotB, r.six.A.join(), r.six.B.join()], [R.set, R.a, R.b, R.serve, R.rotA, R.rotB, R.six.A.join(), R.six.B.join()], `rally ${i}`);
    R.hits.forEach((h, k) => {
      const g = chart.guess(r);
      if (!skip('guess')) guesses[g.skill === h.skill && g.team === h.team ? 'right' : 'wrong']++;
      const t = { id: `${i}-${k}`, skill: h.skill, team: h.team, t: h.t, num: skip('num') ? null : h.num };
      if ('RDF'.includes(h.skill)) { if (!skip('q') && h.grade !== '=') t.q = { '#': 3, '+': 2, '!': 2, '-': 1, '/': 0 }[h.grade]; if (h.to && h.to[1] < 0 && !skip('spot')) t.to = FACE(h.to); }
      if (h.skill === 'A' || h.skill === 'E') if (h.at && !skip('spot')) t.at = FACE(h.at);
      chart.add(r, t);
    });
    const l = r.hits[r.hits.length - 1];
    if (skip('end')) { mine.rallies.push(r); return; }
    l.end = R.won === l.team ? 'win' : 'lose';
    if (l.end === 'lose') delete l.q;
    if ('SA'.includes(l.skill) && R.hits[R.hits.length - 1].to && !skip('spot')) l.to = FACE(R.hits[R.hits.length - 1].to);
    chart.settle(r);
    assert.equal(r.won, R.won, `rally ${i} winner`);
    mine.rallies.push(r);
    ctx = rally.point({ ...ctx, six: r.six }, r.won, true);
  });
  chart.people(mine, { teams, offOf, liberos: Object.fromEntries(['A', 'B'].map((t) => [t, (Object.entries(pack.teams[t].players).find(([, p]) => p.libero) || [])[0]])) });
  return { mine, teams, offOf };
}
const guesses = { right: 0, wrong: 0 };

test('A match charted by hand gives the same score, results and first balls as its file', () => {
  for (const match of SAMPLE.matches) {
    const pack = SAMPLE.rallies[match.id];
    const { mine, teams, offOf } = recharted(match, pack);
    const { put, del } = chart.sync(mine, match, [], { teams, offOf });
    const file = SAMPLE.attacks.filter((a) => a.matchId === match.id && a.rally);
    assert.equal(del.length, 0);
    assert.equal(put.length, pack.rallies.reduce((n, R) => n + R.hits.filter((h) => h.skill === 'A').length, 0));
    const byPlace = new Map(put.map((a) => [a.rally.join(), a]));
    // The second file has slips planted in it. Charting by hand gets those rallies right, so they are left out here.
    const slips = new Set(VB.check.flags(pack, file).map((f) => f.ri));
    assert.equal(slips.size, match.id === 'sample-m2' ? 6 : 0);
    for (const a of file) if (!slips.has(a.rally[0])) {
      const b = byPlace.get(a.rally.join());
      assert.deepEqual([b.team, b.num, b.set, b.scoreA, b.scoreB, b.rot, b.result, b.phase], [a.team, a.num, a.set, a.scoreA, a.scoreB, a.rot, a.result, a.phase || b.phase], `attack ${a.rally}`);
    }
    // Same rallies won, the same way, for the rotation report.
    mine.rallies.forEach((R, i) => slips.has(i) || assert.equal(VB.points.ending(R).t, VB.points.ending(pack.rallies[i]).t, `ending of rally ${i}`));
    // Nothing changes when it is lined up a second time.
    assert.deepEqual(chart.sync(mine, match, put, { teams, offOf }), { put: [], del: [] });
  }
  assert.ok(guesses.right / (guesses.right + guesses.wrong) > 0.85, `next touch guessed right ${guesses.right} of ${guesses.right + guesses.wrong}`);
});

test('Rallies with gaps still make twelve players and a flight for every ball', () => {
  let k = 7;
  const some = (part) => () => (k = (k * 16807) % 2147483647) / 2147483647 < part;
  const gap = some(0.4);
  const match = SAMPLE.matches[0];
  const { mine, teams, offOf } = recharted(match, { ...SAMPLE.rallies[match.id] }, (what) => (what === 'guess' ? true : what === 'end' ? false : gap()));
  mine.rallies.forEach((R, i) => { if (i % 3 === 0) R.six.A = []; if (i % 5 === 0) R.six = { A: [], B: [] }; });
  const out = chart.for3d(mine, VB.DEFAULT_SET_TYPES);
  for (const R of out.rallies) {
    for (const t of ['A', 'B']) assert.ok(chart.full(R.six[t]), 'six different players');
    for (const h of R.hits) assert.ok(h.num && (R.six[h.team].includes(h.num) || out.teams[h.team].players[h.num]), 'everyone who touches it is someone');
    const f = flight.rally(R);
    assert.ok(f.legs.length && f.legs.every((l) => [l.t0, l.t1, ...flight.on(l, (l.t0 + l.t1) / 2)].every(Number.isFinite)));
  }
  // Every attack still has a place in its rally and a result.
  const { put } = chart.sync(mine, match, [], { teams, offOf });
  assert.ok(put.every((a) => a.result && a.rally));
});

test('changing who won a rally moves the score of the ones after it', () => {
  const r = (a, b, won, set = 1) => ({ id: `${set}${a}${b}`, set, a, b, won, fileIx: 0, hits: [] });
  const pack = { rallies: [r(0, 0, 'A'), r(1, 0, 'B'), r(1, 1, 'A'), r(0, 0, 'A', 2)] };
  const ctx = { set: 1, a: 2, b: 1 };
  pack.rallies[1].won = 'A';
  assert.equal(chart.ripple(pack, pack.rallies[1], 'B', ctx), true);
  assert.deepEqual([pack.rallies[2].a, pack.rallies[2].b, ctx.a, ctx.b], [2, 0, 3, 0]);
  assert.deepEqual([pack.rallies[3].a, pack.rallies[3].b], [0, 0]);
});

test('court lines clicked on a picture turn clicks into places on the floor', () => {
  for (const match of SAMPLE.matches) {
    const { marks, netH } = match.videos[0].court[0];
    const F = lens.fit(marks, match.camera, netH, 768 / 432);
    assert.ok(F.off < 0.03 && F.tall);
    for (const p of [[1, 2], [4.5, 0], [8, 7], [-0.5, 3]]) {
      const q = F.toFloor(F.toPicture(p));
      assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6);
    }
    assert.deepEqual(lens.toAttack('far', lens.fromAttack('far', [2, -3])), [2, -3]);
  }
  // Left and right swapped is a mirror image, not a court.
  const m = SAMPLE.matches[0].videos[0].court[0].marks;
  assert.equal(lens.fit({ n3l: m.n3r, n3r: m.n3l, fl: m.fr, fr: m.fl }, 'end', 2.24, 16 / 9), null);
});

/* ---------- matchups ---------- */
const MU = VB.matchup;
test('turning a line-up moves the setter to the rotation asked for', () => {
  const six = ['4', '11', '9', '14', '2', '21']; // setter #4 in position 1
  for (const rot of MU.ORDER) assert.equal(MU.turnTo(six, 1, rot).indexOf('4') + 1, rot);
  assert.deepEqual(MU.turnTo(MU.turnTo(six, 1, 4), 4, 1), six);
  // The film agrees: every rally of the sample has its setter where the rotation says.
  const pack = SAMPLE.rallies['sample-m1'];
  for (const R of pack.rallies) assert.equal(MU.turnTo(R.six.A, R.rotA, 1)[0], '4');
});

test('pairings follow a real set: teams turn when they win the serve back', () => {
  // Play out sets rally by rally with the app's own rules and look every pairing up.
  let k = 3;
  const flip = () => (k = (k * 16807) % 2147483647) / 2147483647;
  for (const weServe of [true, false]) for (const start of [1, 4]) for (const themStart of [2, 5]) {
    const table = MU.pairings(start, themStart, weServe);
    let ctx = { set: 1, a: 0, b: 0, rotA: start, rotB: themStart, serve: weServe ? 'A' : 'B' };
    for (let i = 0; i < 60; i++) {
      const p = table.filter((x) => x.serve === (ctx.serve === 'A' ? 'us' : 'them') && x.us === ctx.rotA);
      assert.equal(p.length, 1);
      assert.equal(p[0].them, ctx.rotB, `${weServe} ${start} ${themStart} rally ${i}`);
      ctx = rally.point(ctx, flip() < 0.5 ? 'A' : 'B', true);
    }
  }
});

test('expected rallies in each pairing match sets played out at random', () => {
  const o = { weServe: true, soUs: 0.62, soThem: 0.55 };
  const w = MU.visits(o);
  let k = 5;
  const chance = () => (k = (k * 48271) % 2147483647) / 2147483647;
  const got = { us: Array(6).fill(0), them: Array(6).fill(0) };
  const N = 20000;
  for (let i = 0; i < N; i++) {
    let [a, b, s, x] = [0, 0, true, 0];
    while (Math.max(a, b) < 25 || Math.abs(a - b) < 2) {
      got[s ? 'us' : 'them'][x % 6]++;
      const won = chance() < (s ? 1 - o.soThem : o.soUs);
      if (won) { a++; if (!s) x++; } else b++;
      s = won;
    }
  }
  for (const t of ['us', 'them']) w[t].forEach((v, i) => assert.ok(Math.abs(v - got[t][i] / N) < 0.12, `${t} ${i}: ${v} and ${got[t][i] / N}`));
});

test('the front row switches to where it plays, and blockers face the other way', () => {
  const pos = { 2: 'OH', 4: 'S', 9: 'MB', 11: 'OH', 14: 'OPP', 21: 'MB' };
  const f = MU.front(['4', '11', '9', '14', '2', '21'], (n) => pos[n]); // positions 4, 3, 2 are 14, 9, 11
  assert.deepEqual(f, { left: '11', middle: '9', right: '14' });
  assert.deepEqual(MU.facing(f, 'left'), ['14', '9']); // their outside meets our right side and middle
  assert.deepEqual(MU.facing(f, 'right'), ['11', '9']);
  assert.deepEqual(Object.values(MU.front(['1', '2', '3', '4', '5', '6'], () => null)), ['4', '3', '2']);
});

test('the best start keeps the picked blocker in front of their hitter', () => {
  const us = { by: MU.fill({ 1: ['4', '11', '9', '14', '2', '21'] }), posOf: (n) => ({ 2: 'OH', 4: 'S', 9: 'MB', 11: 'OH', 14: 'OPP', 21: 'MB' })[n] };
  const them = { by: MU.fill({ 1: ['3', '7', '12', '10', '15', '5'] }), posOf: (n) => ({ 3: 'S', 7: 'OH', 12: 'MB', 10: 'OPP', 15: 'OH', 5: 'MB' })[n] };
  const all = MU.rank({ us, them, themStart: 1, weServe: true, so: {}, target: '7', picks: ['14'], avoid: null });
  assert.equal(all.length, 6);
  // Count by hand for the first: in how many of the pairings with #7 up front is #14 up front too?
  for (const e of all) for (const r of e.rows) if (r.lane) assert.equal(r.good, Number(Object.values(r.mine).includes('14')));
  // Never all of it: the two teams turn at different moments, so a pairing that fits on one serve is one off on the other.
  assert.ok(all[0].share > 0.75 && all[0].share < 0.95 && all[5].share < 0.25, all.map((e) => e.share.toFixed(2)).join(' '));
});

test('who to serve needs real passes there, and says when two are about even', () => {
  const row = (num, pass, rot = 1) => ({ num, pass, rot, spot: [2, -6] });
  const many = (num, pass, n, rot) => Array.from({ length: n }, () => row(num, pass, rot));
  const P = MU.passers([...many('5', 1, 20), ...many('6', 3, 20), row('9', 0)]);
  const s = MU.serveAt(P, 1);
  assert.deepEqual([s.best.num, s.next.num, s.clear, s.spot], ['5', '6', true, [2, -6]]);
  const even = MU.serveAt(MU.passers([...many('5', 2, 6), ...many('6', 2, 6), row('5', 1)]), 1);
  assert.equal(even.clear, false);
  assert.equal(MU.serveAt(P, 4).best, null);
});

test('suggested blockers are never two who take turns in the same spot', () => {
  const us = { by: MU.fill({ 1: ['4', '11', '9', '14', '2', '21'] }), posOf: (n) => ({ 2: 'OH', 4: 'S', 9: 'MB', 11: 'OH', 14: 'OPP', 21: 'MB' })[n] };
  const them = { by: MU.fill({ 1: ['3', '7', '12', '10', '15', '5'] }), posOf: (n) => ({ 3: 'S', 7: 'OH', 12: 'MB', 10: 'OPP', 15: 'OH', 5: 'MB' })[n] };
  assert.deepEqual(MU.suggest(us, '7', them, ['14', '4', '2', '21', '9', '11'].map((num) => ({ num }))), ['14', '21']);
  assert.deepEqual(MU.suggest(us, '10', them, ['14', '4', '2', '21', '9', '11'].map((num) => ({ num }))), ['2', '21']); // on their right: our left side
});

test('a team that subs for its setter keeps the line-up it really used in each rotation', () => {
  const row = (rot, six, own = 1) => ({ rot, six, m: 'm', set: 1, own, opp: 0 });
  const back = ['3', '6', '17', '16', '23', '5']; // setter #3 behind, #16 in front
  const up = ['1', '23', '5', '21', '6', '17']; // the other setter behind, #21 in front of the first setter's spot
  const L = MU.usual([row(1, back, 0), row(1, back), row(4, up), row(4, up), row(4, back)]);
  assert.deepEqual([L.by[1], L.by[4], L.n[4], L.of[4], L.start], [back, up, 2, 3, 1]);
  assert.deepEqual(L.by[3], MU.turnTo(up, 4, 3));
  const f = MU.front(L.by[4], (n) => ({ 21: 'OPP', 5: 'MB', 23: 'OH' })[n]);
  assert.deepEqual(f, { left: '23', middle: '5', right: '21' });
  // The sample teams run a 5-1: the film gives the same six, turned.
  const pts = VB.points.list(VB.touches.list(SAMPLE.matches[0], SAMPLE.rallies['sample-m1'], SAMPLE.attacks.filter((a) => a.matchId === 'sample-m1')), SAMPLE.matches[0].teamA);
  const S1 = MU.usual(pts);
  for (const r of MU.ORDER) assert.deepEqual(S1.by[r], MU.turnTo(S1.by[1], 1, r));
});

/* ---------- color ---------- */
const TN = VB.tone;
test('better and worse need more than a few swings', () => {
  assert.equal(TN.rate(2, 3, 0.4), ''); // two of three says nothing yet
  assert.equal(TN.rate(20, 30, 0.4), 'good2');
  assert.equal(TN.rate(15, 30, 0.4), 'good1');
  assert.equal(TN.rate(20, 30, 0.4, true), 'bad2'); // when less is better
  assert.equal(TN.rate(4, 30, 0.4), 'bad2');
  assert.deepEqual([TN.rate(0, 0, 0.4), TN.rate(1, 2, 0), TN.versus(0, 5, 0, 5)], ['', '', '']);
  assert.equal(TN.versus(60, 100, 40, 100), 'good2');
  assert.equal(TN.versus(6, 10, 4, 10), '');
  assert.equal(TN.mean([3, 3, 2, 3, 3, 3, 2, 3, 3, 3], [1, 2, 3, 0, 2, 1, 3, 2, 1, 2]), 'good2');
  assert.equal(TN.mean([3], [1, 2, 3, 0, 2, 1]), 'good1');
  assert.equal(TN.mean([], [1, 2]), '');
});

test('any kit gives a page that can be read', () => {
  const kits = [['#ffffff', '#c8102e'], ['#000000', '#ffffff'], ['#ffd100', '#1b1b1b'], ['#b8112b', '#13264f'], ['#f4f4f4', '#eeeeee'], ['#101820', '#0b1a2a'], ['#7ec8e3', '#ffffff'], ['bad', null]];
  for (const [main, second] of kits) {
    const c = TN.team({ main, second });
    assert.ok(TN.contrast(c.band, c.ink) >= 4.5, `title on ${main}`);
    assert.ok(TN.contrast(c.deep, '#f5f2ef') >= 4.5, `marks for ${main}: ${c.deep}`);
    assert.ok(TN.contrast(c.band, c.stripe) >= 1.2, `stripe of ${main}`);
    for (let t = 0; t <= 1; t += 0.02) { const bg = TN.shade(c.hue, t); assert.ok(TN.contrast(bg, TN.inkOn(bg)) >= 4.5, `number on ${bg}`); }
  }
  assert.ok(TN.team(null).band);
});

test('the same share is equally dark in every lane color, and darker means more', () => {
  for (const t of [0.1, 0.4, 0.8]) {
    const L = VB.LANES.map((l) => TN.toLch(TN.shade(l.color, t))[0]);
    assert.ok(Math.max(...L) - Math.min(...L) < 0.02, `${t}: ${L}`);
  }
  for (const l of VB.LANES) { const L = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => TN.toLch(TN.shade(l.color, t))[0]); assert.ok(L.every((x, i) => !i || x < L[i - 1])); }
  for (const hex of ['#009c82', '#1f5f9e', '#ffffff', '#000000']) assert.equal(TN.fromLch(TN.toLch(hex)), hex);
});

/* ---------- setter forecast ---------- */
const FC = VB.forecast;
const setterWho = (n, rule, seed, matches = 1) => {
  let k = seed;
  const chance = () => (k = (k * 48271) % 2147483647) / 2147483647;
  return Array.from({ length: n }, (_, i) => {
    const r = { m: 'm' + (i % matches), set: 1 + Math.floor((i * 5) / n), rot: 1 + Math.floor(chance() * 6), pass: [0, 1, 2, 3, 3, 2][Math.floor(chance() * 6)], phase: chance() < 0.5 ? 'first' : 'trans', type: 'x' };
    let u = chance();
    const o = rule(r);
    r.lane = FC.LANES.find((l) => (u -= o[l]) < 0) || 'back';
    return r;
  });
};
const noPattern = () => ({ left: 0.45, middle: 0.22, right: 0.22, back: 0.11 });
const pattern = (r) => (r.pass < 2 ? { left: 0.75, middle: 0.02, right: 0.18, back: 0.05 } : r.rot > 3 ? { left: 0.3, middle: 0.35, right: 0.2, back: 0.15 } : noPattern());

test('a forecast is only offered when it beats the usual split on sets it has not seen', () => {
  let [lucky, found] = [0, 0];
  for (let i = 0; i < 100; i++) {
    if (FC.test(setterWho(180, noPattern, 100 + i)).ok) lucky++;
    if (FC.test(setterWho(400, pattern, 500 + i, 3)).ok) found++;
  }
  assert.ok(lucky <= 4, `shown for ${lucky} of 100 setters without a pattern`);
  assert.ok(found >= 90, `found ${found} of 100 real patterns`);
  assert.equal(FC.test(setterWho(60, pattern, 3)).few, true);
});

test('forecast odds add up, follow the pass, and a match is never used to forecast itself', () => {
  const rows = setterWho(400, pattern, 9, 2);
  const M = FC.train(FC.usable(rows));
  const [poor, great] = [0, 3].map((pass) => M.odds({ rot: 5, pass, phase: 'first' }));
  for (const o of [poor, great]) assert.ok(Math.abs(FC.LANES.reduce((n, l) => n + o[l], 0) - 1) < 1e-9);
  assert.ok(poor.left > great.left + 0.2 && great.middle > poor.middle);
  // Two matches that set in opposite ways: anything learned from the other one is wrong, so there is nothing to offer.
  const flip = rows.map((r) => (r.m === 'm0' ? r : { ...r, lane: { left: 'right', right: 'left', middle: 'back', back: 'middle' }[r.lane] }));
  assert.equal(FC.test(flip).ok, false);
  assert.equal(FC.usable([{ lane: 'left', type: 'Dump' }, { lane: '', type: 'x' }]).length, 0);
});

/* ---------- playbook ---------- */
const PL = VB.plays;
const JOB = { 1: 'S', 2: 'OH', 3: 'MB', 4: 'OPP', 5: 'OH', 6: 'MB', 9: 'DS' };
const ctx = { posOf: (n) => JOB[n], libero: '9', types: VB.DEFAULT_SET_TYPES, known: {}, liked: () => null };
const newPlay = (o = {}) => PL.start({ id: 'p', name: 'Play', teamId: 't', wsId: 'w', six: ['1', '2', '3', '4', '5', '6'], rot: 1, ...ctx, ...o });

test('a new play gives every hitter a run they can make, and the libero the pass', () => {
  for (const rot of PL.ORDER) {
    const p = newPlay({ six: MU.turnTo(['1', '2', '3', '4', '5', '6'], 1, rot), rot });
    assert.ok(PL.valid(p), `rotation ${rot}`);
    assert.equal(p.setter, '1');
    assert.equal(p.passer, '9');
    assert.equal(PL.clash(p), null, `rotation ${rot}`);
    assert.ok(p.runs.length >= 3 && !p.runs.some((r) => r.num === '1' || r.num === '9'));
    for (const r of p.runs) {
      const lane = VB.DEFAULT_SET_TYPES.find((t) => t.id === r.type).lane;
      assert.equal(lane === 'back', PL.isBack(p.six, r.num), `#${r.num} ${r.type}`);
      if (lane === 'back') assert.ok(r.at[1] <= PL.LINE);
    }
  }
});

test('a play uses the team’s own set times and spots, and what each hitter likes', () => {
  const swings = [...Array(6)].map((_, i) => ({ type: 'Go', sec: 0.8 + i * 0.02, at: [0.4, -1.3] })).concat({ type: '1', sec: 0.2, at: [5, -1] });
  const known = PL.learn(swings);
  assert.deepEqual(known, { Go: { sec: 0.85, n: 6, at: [0.4, -1.3] } });
  const p = newPlay({ known, liked: (n) => (n === '2' ? 'Go' : n === '3' ? 'Slide' : n === '4' ? 'Pipe' : null) });
  const of = (n) => p.runs.find((r) => r.num === n);
  assert.deepEqual([of('2').type, of('2').sec, of('2').at], ['Go', 0.85, [0.4, -1.3]]);
  assert.equal(of('3').type, '1'); // the right side is taken, so the middle does not start with a slide into them
  assert.equal(of('4').type, '5'); // a front-row hitter is not given a back-row set
});

test('runs stay possible, and two that would collide are named', () => {
  const r = PL.fix({ num: '5', type: 'Pipe', from: [4, -3], at: [12, -1], sec: 9, shot: [20, -4], style: 'H' }, true);
  assert.deepEqual([r.at, r.sec, r.shot], [[9.2, PL.LINE], 2.2, [8.8, 0.6]]);
  assert.ok(r.from[1] <= r.at[1] - 1.2 && Math.hypot(r.from[0] - r.at[0], r.from[1] - r.at[1]) >= 1.9);
  const p = newPlay();
  p.runs = [PL.run('3', 'Slide', VB.DEFAULT_SET_TYPES), { ...PL.run('4', '5', VB.DEFAULT_SET_TYPES), sec: 0.9 }];
  assert.deepEqual(PL.clash(p), ['3', '4']);
  assert.equal(PL.peak(0.3), null);
  assert.ok(PL.peak(1.35) > 4 && PL.peak(0.95) < 3.6);
});

test('turning a play keeps the runs of whoever stays in their row', () => {
  const p = newPlay();
  p.runs.find((r) => r.num === '3').sec = 0.71;
  const q = PL.reseat(p, { six: MU.turnTo(p.base, 1, 6), rot: 6, ...ctx });
  assert.ok(PL.valid(q));
  assert.equal(q.six[5], '1');
  assert.equal(q.runs.find((r) => r.num === '3').sec, 0.71);
  for (const r of q.runs) assert.equal(VB.DEFAULT_SET_TYPES.find((t) => t.id === r.type).lane === 'back', PL.isBack(q.six, r.num));
});

test('each hitter gets the ball once, on the time that was drawn', () => {
  const p = newPlay();
  const list = PL.rallies(p, ['1', '2', '3', '4', '5', '6']);
  assert.deepEqual(list.map((r) => r.plan.num), p.runs.map((r) => r.num));
  for (const [i, r] of list.entries()) {
    const ev = VB.flight.contacts(r, () => 0.5);
    VB.flight.clock(ev);
    const [set, hit] = [ev.find((e) => e.skill === 'E'), ev.find((e) => e.skill === 'A')];
    assert.ok(Math.abs(hit.t - set.t - p.runs[i].sec) < 0.02);
    assert.deepEqual(hit.c, p.runs[i].at);
    assert.equal(r.plan.runs.length, p.runs.length);
  }
  for (const bad of [null, {}, { ...p, setter: '77' }, { ...p, passer: p.setter }, { ...p, runs: [{ num: '2' }] }, { ...p, runs: [p.runs[0], p.runs[0]] }, { ...p, pass: [NaN, 1] }]) assert.equal(PL.valid(bad), false);
});

test('buttons, menu lines and the team row stay readable in any team color', () => {
  const hx = [0, 51, 102, 153, 204, 255];
  for (const r of hx) for (const g of hx) for (const b of hx) for (const second of ['#ffffff', '#000000', '#d0390f']) {
    const main = '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
    const t = TN.team({ main, second });
    const at = `${main} and ${second}`;
    assert.ok(TN.contrast('#ffffff', t.dark) >= 4.5, `team row, ${at}`);
    assert.ok(TN.contrast(t['app-ink'], t.app) >= 4.5, `button text, ${at}`);
    assert.ok(TN.contrast(t.app, '#f5f2ef') >= 3, `button on the page, ${at}`);
    assert.ok(TN.contrast(t.lit, '#2a2622') >= 3.9, `menu line, ${at}`);
    assert.ok(TN.contrast(t['lit-ink'], t.lit) >= 4.5, `button on black, ${at}`);
    assert.equal(t.away, t.ink === '#ffffff' ? 'multiply' : 'screen');
  }
});
