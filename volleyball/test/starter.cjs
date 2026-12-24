/*
 * Builds a copy of the app with tools/make-starter.cjs from an invented match, and opens it the way a coach would:
 * once in a new browser, and once in a browser that already has the app and the coach's own work in it.
 *   node volleyball/test/starter.cjs
 */
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

global.window = { VB: {} };
global.VB = window.VB;
for (const f of ['js/core/const', 'js/core/geometry', 'js/core/rally', 'js/core/stats', 'js/core/importer', 'sample/sample-data']) require(`../${f}.js`);
const fixture = require('./fixture.cjs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-'));
const file = path.join(tmp, 'match.dvw');
fs.writeFileSync(file, fixture.dvw(window.VB, 'sample-m1'));
const tool = path.join(__dirname, '../tools/make-starter.cjs');
const copy = path.join(tmp, 'copy');
const make = (...a) => execFileSync('node', [tool, ...a], { encoding: 'utf8', stdio: 'pipe' });
make('--out', copy, '--home', 'Harbor', '--away', 'Mesa', '--home-colors', '#112233,#445566', file);
assert.throws(() => make('--out', path.join(__dirname, 'x'), '--home', 'Harbor', '--away', 'Mesa', file), 'real data must not land in the app folder');
assert.ok(!fs.existsSync(path.join(copy, 'test')) && !fs.existsSync(path.join(copy, 'tools')));

const url = (dir) => 'file://' + path.join(dir, 'index.html');
const errors = [];
const ok = (m) => console.log('ok  ' + m);
const open = async (name) => {
  const ctx = await chromium.launchPersistentContext(path.join(tmp, name), { viewport: { width: 1280, height: 800 } });
  const p = ctx.pages()[0];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return { ctx, p };
};
const see = async (p, dir) => { await p.goto('about:blank'); await p.goto(url(dir)); await p.waitForSelector('.matches, .blank-state'); };
const titles = (p) => p.locator('.match h2').allTextContents();

async function fresh() {
  const { ctx, p } = await open('new');
  await see(p, copy);
  assert.deepEqual(await titles(p), ['Harbor vs Mesa']);
  assert.equal(await p.locator('.match-act .btn.primary').textContent(), 'Add video');
  assert.equal(await p.locator('.match-act button', { hasText: 'Watch in 3D' }).count(), 1);
  assert.deepEqual(await p.evaluate(() => { const m = [...VB.store.data.matches.values()].find((x) => x.source); return VB.replay.pack(m).teams.A.colors; }), { main: '#112233', second: '#445566' });
  assert.equal(await p.evaluate(() => VB.app.ws().name + '/' + VB.app.team().name), 'Harbor/Harbor');
  ok('a new browser opens on the starter match, home team first');
  await p.evaluate(() => { location.hash = '#/attackers'; });
  await p.waitForFunction(() => /Attackers/.test(document.querySelector('h1, .page-head')?.textContent || '') && !document.querySelector('.blank-state'));
  assert.ok(await p.evaluate(() => VB.app.rows().length) > 40);
  ok('its reports fill in');
  await see(p, copy);
  assert.equal(await p.evaluate(() => [...VB.store.data.matches.values()].filter((m) => m.source).length), 1);
  assert.equal(await p.evaluate(() => VB.store.data.matches.has('sample-m1')), true);
  ok('opening it again adds nothing, and the sample is still in the menu');
  // A copy from before the app kept rallies, opened with this one.
  await p.evaluate(async () => {
    const m = [...VB.store.data.matches.values()].find((x) => x.source);
    await VB.store.saveRallies(m.id, null);
    await VB.store.put('attacks', ...VB.store.attacksOf(m.id).map(({ rally, ...a }, i) => (i ? a : { ...a, path: [[1, -4], [2, -1]] })));
  });
  await see(p, copy);
  assert.ok(await p.evaluate(() => { const m = [...VB.store.data.matches.values()].find((x) => x.source); const a = VB.store.attacksOf(m.id); return VB.replay.has(m) && a.every((x) => x.rally) && a[0].path.length === 2; }));
  ok('a starter match added by an older copy gets its rallies, and keeps traced runs');
  await p.evaluate(() => VB.store.deleteMatch([...VB.store.data.matches.values()].find((m) => m.source).id));
  await see(p, copy);
  assert.equal(await p.evaluate(() => [...VB.store.data.matches.values()].filter((m) => m.source).length), 0);
  ok('once deleted it stays deleted');
  await ctx.close();
}

async function existing() {
  const { ctx, p } = await open('used');
  await see(p, path.join(__dirname, '..'));
  assert.equal((await titles(p)).length, 2);
  await p.evaluate(async () => {
    const { store } = VB;
    await store.put('workspaces', { id: 'w1', name: 'harbor' });
    await store.put('teams', { id: 't1', wsId: 'w1', name: 'Harbor', roster: [{ num: '99', name: 'Q. Own', pos: 'OH' }] }, { id: 't2', wsId: 'w1', name: 'Delta', roster: [] });
    const m = JSON.parse(JSON.stringify(VB.SAMPLE.matches[0]));
    await store.put('matches', { ...m, id: 'mine', wsId: 'w1', teamA: 't1', teamB: 't2', title: 'Harbor vs Delta', date: '2026-01-05' });
    await store.put('attacks', { ...JSON.parse(JSON.stringify(VB.SAMPLE.attacks[0])), id: 'a1', matchId: 'mine' });
  });
  const before = await p.evaluate(() => JSON.stringify([VB.store.data.matches.get('mine'), VB.store.attacksOf('mine')]));
  await see(p, copy);
  assert.deepEqual((await titles(p)).sort(), ['Harbor vs Delta', 'Harbor vs Mesa']);
  assert.equal(await p.evaluate(() => JSON.stringify([VB.store.data.matches.get('mine'), VB.store.attacksOf('mine')])), before);
  assert.equal(await p.evaluate(() => VB.store.data.teams.get('t1').roster.find((x) => x.num === '99').name), 'Q. Own');
  assert.equal(await p.evaluate(() => [...VB.store.data.workspaces.values()].filter((w) => /^harbor$/i.test(w.name)).length), 1);
  ok("a coach's own matches, tags and roster are kept, and the starter joins the same team");
  await ctx.close();
}

Promise.all([fresh(), existing()]).then(() => {
  assert.deepEqual(errors, []);
  ok('no page errors');
}).catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
