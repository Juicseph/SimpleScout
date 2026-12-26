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
// Two teams with a logo each (one pixel): the opponent in the match, and one there is no film of.
const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
fs.writeFileSync(path.join(tmp, 'dot.png'), Buffer.from(DOT, 'base64'));
fs.writeFileSync(path.join(tmp, 'teams.json'), JSON.stringify([{ name: 'Mesa', note: 'West', colors: '#a80532,#5e6a71', logo: 'dot.png' }, { name: 'Harbor', note: 'West', colors: '#000000,#ffffff' }, { name: 'Juniper', logo: 'dot.png' }]));
make('--out', copy, '--home', 'Harbor', '--away', 'Mesa', '--home-colors', '#112233,#445566', '--teams', path.join(tmp, 'teams.json'), file);
// The next copy: Mesa's colors were packed wrong, and so were Harbor's.
const next = path.join(tmp, 'next');
fs.writeFileSync(path.join(tmp, 'teams2.json'), JSON.stringify([{ name: 'Mesa', note: 'West', colors: '#203040,#c0b45f', was: '#a80532,#5e6a71', logo: 'dot.png' }, { name: 'Harbor', colors: '#0a6b3c,#e0b030', was: '#112233,#445566' }]));
make('--out', next, '--home', 'Harbor', '--away', 'Mesa', '--home-colors', '#112233,#445566', '--teams', path.join(tmp, 'teams2.json'), file);
assert.throws(() => make('--out', path.join(__dirname, 'x'), '--home', 'Harbor', '--away', 'Mesa', file), 'real data must not land in the app folder');
assert.ok(!fs.existsSync(path.join(copy, 'test')) && !fs.existsSync(path.join(copy, 'tools')));

// Logos for schools the app knows: one gets the logo and its colors when it first comes in.
const dressed = path.join(tmp, 'dressed');
const LOGO = 'data:image/png;base64,' + DOT;
fs.writeFileSync(path.join(tmp, 'logos.json'), JSON.stringify({ teams: { 'Boise State': { logo: LOGO, colors: { main: '#0a3b8c', second: '#f06020' } }, 'Utah State': { logo: LOGO, colors: { main: '#102030', second: '#a0b0c0' } } }, conferences: { pac12: LOGO } }));
make('--out', dressed, '--home', 'Harbor', '--away', 'Mesa', '--home-colors', '#112233,#445566', '--logos', path.join(tmp, 'logos.json'), file);
fs.writeFileSync(path.join(tmp, 'logos2.json'), JSON.stringify({ teams: { Harbor: { logo: LOGO } } }));
assert.throws(() => make('--out', path.join(tmp, 'none'), '--home', 'Harbor', '--away', 'Mesa', '--logos', path.join(tmp, 'logos2.json'), file), /Harbor/, 'a school that is not on the list is refused');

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
const titles = (p) => p.locator('.match h3').allTextContents();

async function fresh() {
  const { ctx, p } = await open('new');
  await see(p, copy);
  assert.deepEqual(await titles(p), ['Harbor vs Mesa']);
  assert.equal(await p.locator('.match').getByRole('button', { name: 'Add video' }).count(), 1);
  assert.equal(await p.locator('.match').getByRole('button', { name: 'Watch in 3D' }).count(), 1);
  assert.deepEqual(await p.evaluate(() => { const m = [...VB.store.data.matches.values()].find((x) => x.source); return VB.replay.pack(m).teams.A.colors; }), { main: '#112233', second: '#445566' });
  assert.equal(await p.evaluate(() => VB.app.ws().name + '/' + VB.app.team().name), 'Harbor/Harbor');
  ok('a new browser opens on the starter match, home team first');
  await p.evaluate(() => { location.hash = '#/attackers'; });
  await p.waitForFunction(() => /Attackers/.test(document.querySelector('h1, .page-head')?.textContent || '') && !document.querySelector('.blank-state'));
  assert.ok(await p.evaluate(() => VB.app.rows().length) > 40);
  ok('its reports fill in');
  const teams = () => p.evaluate(() => VB.store.teamsOf(VB.app.ws().id).map((t) => [t.name, t.note || '', !!t.logo, (t.colors || {}).main || '']).sort());
  assert.deepEqual(await teams(), [['Harbor', 'West', false, '#112233'], ['Juniper', '', true, ''], ['Mesa', 'West', true, '#a80532']]);
  assert.deepEqual(await p.locator('.team-pick').evaluateAll((o) => o.map((x) => x.title)), ['Harbor', 'Juniper, no film yet', 'Mesa']);
  ok('the teams packed with it are in the row, with their logos');
  await p.evaluate(async () => { const t = VB.store.teamsOf(VB.app.ws().id).find((x) => x.name === 'Juniper'); await VB.store.forgetTeams(t.id); });
  await see(p, copy);
  assert.equal(await p.evaluate(() => [...VB.store.data.matches.values()].filter((m) => m.source).length), 1);
  assert.equal(await p.evaluate(() => VB.store.data.matches.has('sample-m1')), true);
  assert.equal((await teams()).length, 2);
  ok('opening it again adds nothing, a team taken off stays off, and the sample is still in the menu');
  // A copy from before the app kept rallies, opened with this one.
  await p.evaluate(async () => {
    const m = [...VB.store.data.matches.values()].find((x) => x.source);
    await VB.store.saveRallies(m.id, null);
    await VB.store.put('attacks', ...VB.store.attacksOf(m.id).map(({ rally, ...a }, i) => (i ? a : { ...a, path: [[1, -4], [2, -1]] })));
  });
  await see(p, copy);
  assert.ok(await p.evaluate(() => { const m = [...VB.store.data.matches.values()].find((x) => x.source); const a = VB.store.attacksOf(m.id); return VB.replay.has(m) && a.every((x) => x.rally) && a[0].path.length === 2; }));
  ok('a starter match added by an older copy gets its rallies, and keeps traced runs');
  // The coach changed Harbor's colors; Mesa still has the ones it came with.
  await p.evaluate(async () => { const t = VB.store.teamsOf(VB.app.ws().id).find((x) => x.name === 'Harbor'); await VB.store.put('teams', { ...t, colors: { main: '#123456', second: '#abcdef' } }); });
  await see(p, next);
  assert.deepEqual((await teams()).map((t) => [t[0], t[3]]), [['Harbor', '#123456'], ['Mesa', '#203040']]);
  assert.ok(await p.evaluate(() => [...VB.store.data.teams.values()].every((t) => !('was' in t))));
  ok('new packed colors replace the old packed ones, never the coach\'s own');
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
    await store.put('teams', { id: 't1', wsId: 'w1', name: 'Harbor', note: 'My own words', roster: [{ num: '99', name: 'Q. Own', pos: 'OH' }] }, { id: 't2', wsId: 'w1', name: 'Delta', roster: [] });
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
  assert.deepEqual(await p.evaluate(() => VB.store.teamsOf('w1').map((t) => [t.name, t.note || '']).sort()), [['Delta', ''], ['Harbor', 'My own words'], ['Juniper', ''], ['Mesa', 'West']]);
  ok("a coach's own matches, tags and roster are kept, and the starter joins the same team");
  await ctx.close();
}

async function logos() {
  const { ctx, p } = await open('logos');
  await see(p, copy);
  // Two schools that came in without logos, and one the coach gave a logo.
  await p.evaluate(async (logo) => {
    const wsId = VB.app.ws().id;
    await VB.store.put('teams', { id: 'l1', wsId, name: 'Boise State', roster: [], fileNames: ['Boise State University'], listed: true }, { id: 'l2', wsId, name: 'Utah State', roster: [], fileNames: ['Utah State University'], listed: true, logo: logo + '#own', colors: { main: '#ffffff', second: '#000000' } });
    await VB.schools.tidy();
  }, LOGO);
  const got = () => p.evaluate(() => ['l1', 'l2'].map((id) => { const t = VB.store.data.teams.get(id); return [(t.logo || '').slice(-4), (t.colors || {}).main || '']; }));
  assert.deepEqual(await got(), [['', ''], ['#own', '#ffffff']]);
  await see(p, dressed);
  assert.deepEqual(await got(), [[DOT.slice(-4), '#0a3b8c'], ['#own', '#ffffff']]);
  ok('a copy with school logos gives them to the teams without one, and leaves the coach\'s alone');
  await p.evaluate(async () => { const t = VB.store.data.teams.get('l1'); await VB.store.put('teams', { ...t, logo: '', colors: null }); });
  await see(p, dressed);
  assert.deepEqual((await got())[0], ['', '']);
  ok('a logo the coach took off stays off');
  await ctx.close();
}

Promise.all([fresh(), existing(), logos()]).then(() => {
  assert.deepEqual(errors, []);
  ok('no page errors');
}).catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
