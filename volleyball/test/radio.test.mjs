// The radio call: what is said about a rally, and that it fits. Run with: node --test volleyball/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['const', 'geometry', 'rally', 'stats', 'importer', 'touches', 'points', 'radio']) require(`../js/core/${f}.js`);
require('../sample/sample-data.js');
const { VB } = globalThis;
const Q = VB.radio;
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

const us = { name: 'Ridgeline', roster: [{ num: '4', name: 'J. Hart' }, { num: '11', name: 'Mia Kim' }, { num: '7', name: '' }] };
const them = { name: 'Copper Valley', roster: [{ num: '3', name: 'A. Nguyen', say: 'win' }, { num: '9', name: 'B.' }] };
const who = Q.cast(us, them);
const hit = (team, skill, num, grade = '+') => ({ team, skill, num, grade });
const rally = (hits, won, o = {}) => ({ set: 2, a: 8, b: 5, serve: hits[0].team, won, hits, ...o });
const words = (R, o) => Q.script(R, who, o).map((l) => l.text);

test('a player is called by the name, by how the coach says it sounds, or by the number', () => {
  assert.deepEqual([who.of('A', '4'), who.of('A', '11'), who.of('A', '7'), who.of('B', '3'), who.of('B', '9'), who.of('B', '40')], ['Hart', 'Kim', 'number 7', 'win', 'number 9', 'number 40']);
  assert.equal(who.of('A', ''), ''); // nobody wrote them down
  assert.equal(who.of('A', '901'), ''); // a stand-in for someone nobody wrote down
  assert.equal(Q.cast({ name: 'SDS', say: 'San Dela', roster: [] }, them).name.A, 'San Dela');
});

test('a rally is told touch by touch, with its ending and the score after it', () => {
  const R = rally([hit('A', 'S', '4', '-'), hit('B', 'R', '3', '#'), hit('B', 'E', '9'), hit('B', 'A', '3', '-'), hit('A', 'D', '11'), hit('A', 'E', '4'), hit('A', 'A', '7', '#')], 'A');
  const type = { 3: 'Go', 6: '1' };
  assert.deepEqual(words(R, { typeOf: (hi) => type[hi] }), ['Ridgeline 8, 5. Hart to serve', 'perfect pass, win', 'number 9 sets win outside', 'dug by Kim', 'middle to number 7', 'Kill, number 7', 'Ridgeline 9, 5']);
  assert.equal(words({ ...R, a: 24, b: 20 }, { over: true }).pop(), 'Ridgeline wins set 2, 25 20');
  assert.equal(words({ ...R, a: 0, b: 0 }, { opens: true })[0], 'Set 2. Hart to serve for Ridgeline');
  assert.equal(words({ ...R, a: 4, b: 5 }).pop(), '5 all');
});

test('every way a point ends is called for the side that did it', () => {
  const serve = hit('A', 'S', '4');
  const end = (hits, won) => Q.script(rally(hits, won), who).find((l) => l.kind === 'end').text;
  assert.equal(end([hit('A', 'S', '4', '#')], 'A'), 'Ace, Hart');
  assert.equal(end([hit('A', 'S', '4', '=')], 'B'), 'Hart misses the serve');
  assert.equal(end([hit('A', 'S', '', '=')], 'B'), 'The serve is an error');
  assert.equal(end([serve, hit('B', 'R', '3', '=')], 'A'), 'Ace, Hart');
  assert.equal(end([serve, hit('B', 'R', '3'), hit('B', 'E', '9'), hit('B', 'A', '3', '/'), hit('A', 'B', '11', '#')], 'A'), 'Blocked by Kim');
  assert.equal(end([serve, hit('B', 'R', '3'), hit('B', 'E', '9'), hit('B', 'A', '3', '=')], 'A'), 'Hitting error, win');
  assert.equal(end([serve, hit('B', 'R', '3'), hit('B', 'E', '9'), hit('B', 'A', '', '#')], 'B'), 'Kill');
});

test('nothing is made up when it was not tagged', () => {
  // Only the serve and the winner are known, or the rally is still being tagged.
  assert.deepEqual(words(rally([hit('A', 'S', '4')], 'B', { quick: true })), ['Ridgeline 8, 5. Hart to serve']);
  const open = Q.script(rally([hit('A', 'S', '4'), hit('B', 'R', '')], null), who);
  assert.deepEqual(open.map((l) => l.kind), ['serve']);
  assert.deepEqual(Q.script({ hits: [] }, who), []);
  const [k] = Q.swing({ team: 'A', num: '11', type: 'Go', result: 'kill' }, who, VB.DEFAULT_SET_TYPES);
  assert.deepEqual([k.text, k.short, k.kind], ['Kill, Kim outside', 'Kill, Kim', 'end']);
  assert.equal(Q.swing({ team: 'A', num: '11', type: null, result: 'blocked' }, who, [])[0].text, 'Kim is blocked');
  assert.deepEqual(Q.swing({ team: 'A', num: '', type: null, result: 'dug' }, who, []), []);
});

const R = rally([hit('A', 'S', '4', '-'), hit('B', 'R', '3', '#'), hit('B', 'E', '9'), hit('B', 'A', '3', '-'), hit('A', 'D', '11'), hit('A', 'E', '4'), hit('A', 'A', '7', '#')], 'A');
const lines = Q.script(R, who, { typeOf: () => 'Go' });
const fits = (P) => P.forEach((x, i) => { near(x.end - x.at, x.long, 1e-6); if (i) assert.ok(x.at >= P[i - 1].end - 1e-6, `"${x.text}" talks over "${P[i - 1].text}"`); });
const timed = (P, rate = 1) => P.map((x) => ({ ...x, long: Q.secs(x.text) * rate }));

test('lines never talk over each other, and the ending is always said', () => {
  for (const step of [0.25, 0.5, 0.9, 1.3, 2]) for (const rate of [0.25, 0.5, 1, 2]) {
    const P = Q.plan(lines, R.hits.map((_, i) => 10 + i * step), { rate });
    fits(timed(P, rate));
    const end = P.find((x) => x.kind === 'end');
    assert.ok(end, `no ending at ${step} s a touch and ${rate} speed`);
    assert.ok(end.at - (10 + 6 * step) <= (0.1 + Q.LATE) * rate + 1e-6, 'the ending comes late');
    assert.ok(P.every((x) => x.kind === 'serve' || x.at >= 10 + x.hi * step - 1e-6), 'nothing is said before it happens');
  }
});

test('a fast rally is told in fewer words, and slow motion in more', () => {
  const said = (rate) => Q.plan(lines, R.hits.map((_, i) => 10 + i * 0.9), { rate });
  const long = (rate) => said(rate).reduce((n, x) => n + x.text.length, 0);
  assert.ok(long(0.25) > long(1) && long(1) > long(2));
  const [slow, quick] = [said(0.25), said(1)].map((P) => P.find((x) => x.kind === 'set').text);
  assert.equal(slow, 'number 9 sets win outside');
  assert.ok(quick.length < slow.length);
  // The server is named before the ball is hit, unless the film starts too late for it.
  const s = said(1)[0];
  assert.ok(s.kind === 'serve' && s.end <= 10 - Q.LEAD + 1e-6);
  assert.ok(!Q.plan(lines, R.hits.map((_, i) => 10 + i), { from: 9.5 }).some((x) => x.kind === 'serve'));
  assert.equal(Q.plan(lines, R.hits.map((_, i) => 10 + i), { from: 8 })[0].text, 'Hart to serve');
});

test('the score is not said twice in a row, but comes again after a long wait', () => {
  const at = (t, k) => ({ key: k, lines: Q.script({ ...R, a: 8 + k }, who, { typeOf: () => 'Go' }), times: R.hits.map((_, i) => t + i) });
  const close = Q.track([at(10, 0), at(22, 1)]);
  assert.deepEqual(close.filter((x) => ['score', 'serve'].includes(x.kind)).map((x) => x.text), ['Ridgeline 8, 5. Hart to serve', 'Ridgeline 9, 5', 'Hart to serve', 'Ridgeline 10, 5']);
  const apart = Q.track([at(10, 0), at(40, 1)]);
  assert.equal(apart.filter((x) => x.kind === 'serve')[1].text, 'Ridgeline 9, 5. Hart to serve');
  // From the middle of the first one: what has been is not said.
  const late = Q.track([at(10, 0), at(40, 1)], { from: 14.6 });
  assert.ok(late[0].at >= 14.6 && late[0].hi >= 4);
  assert.ok(Q.track([at(10, 0)], { until: 16.5 }).every((x) => x.kind === 'end' || x.end <= 16.5));
});

test('the whole sample match can be called at every speed', () => {
  const m = VB.SAMPLE.matches[0];
  const pack = VB.SAMPLE.rallies[m.id];
  const cast = Q.cast(...[m.teamA, m.teamB].map((id) => VB.SAMPLE.teams.find((t) => t.id === id)));
  const rs = [];
  for (const r of VB.touches.list(m, pack, VB.SAMPLE.attacks.filter((a) => a.matchId === m.id))) {
    if (!rs.length || rs[rs.length - 1].key !== r.ri) rs.push({ key: r.ri, times: [], lines: Q.script(r.R, cast) });
    rs[rs.length - 1].times.push(r.a.t);
  }
  for (const rate of [0.5, 1]) {
    const P = timed(Q.track(rs, { rate }), rate);
    fits(P);
    assert.equal(P.filter((x) => x.kind === 'end').length, pack.rallies.length);
    assert.ok(P.every((x) => !/undefined|null|#/.test(x.text)));
  }
});
