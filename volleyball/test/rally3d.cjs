/*
 * Checks the 3D view from the coach's side: opening it from a match, from the clips behind a stat, and from an imported file.
 *   node volleyball/test/rally3d.cjs [screenshot-folder]
 * Uses only the invented sample and fixture matches. Needs Playwright.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const fixture = require('./fixture.cjs');

for (const f of ['const', 'geometry', 'rally', 'stats']) require(`../js/core/${f}.js`);
require('../sample/sample-data.js');
const { VB } = globalThis;
const SHOTS = process.argv[2];
const URL_ = 'file://' + path.join(__dirname, '../index.html');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rally3d-'));
const errors = [];
const ok = (m) => console.log('ok  ' + m);
const sample = VB.SAMPLE.rallies['sample-m1'].rallies;

async function start(name) {
  const ctx = await chromium.launchPersistentContext(path.join(tmp, name), { viewport: { width: 1000, height: 660 }, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await ctx.addInitScript(() => { delete window.showOpenFilePicker; Object.getPrototypeOf(window).showOpenFilePicker = undefined; });
  const p = ctx.pages()[0];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(URL_);
  await p.waitForSelector('.match');
  return { ctx, p };
}
async function viewer(p) {
  await p.waitForSelector('dialog.replay[open] iframe');
  const f = await (await p.$('dialog.replay iframe')).contentFrame();
  await f.waitForFunction('window.READY', null, { timeout: 90000 });
  return f;
}
const card = (p, name) => p.locator('.match', { hasText: name });
const shot = (p, name) => SHOTS && p.screenshot({ path: path.join(SHOTS, name + '.png') });

async function fromSample() {
  const { ctx, p } = await start('sample');
  await card(p, 'Ridgeline').locator('button', { hasText: 'Watch in 3D' }).click();
  let f = await viewer(p);
  await f.locator('#play.on').click();
  assert.equal(await f.locator('#title').textContent(), 'Set 1, 0–0');
  assert.match(await f.locator('#rec').textContent(), /not video/);
  await f.locator('#open').click();
  assert.equal(await f.locator('#rows button').count(), sample.length);
  await f.locator('#fnum').selectOption('A11');
  assert.equal(await f.locator('#rows button').count(), sample.filter((r) => r.hits.some((h) => h.team === 'A' && h.num === '11')).length);
  await shot(p, '3d-list');
  ok(`a match opens in 3D with all ${sample.length} rallies, and the list filters by player`);

  await f.locator('#rows button').nth(2).click();
  await f.waitForFunction(() => document.querySelector('#title').textContent !== 'Set 1, 0–0' && document.querySelector('#busy').hidden);
  const want = sample.filter((r) => r.hits.some((h) => h.team === 'A' && h.num === '11'))[2];
  assert.equal(await f.locator('#title').textContent(), `Set ${want.set}, ${want.a}–${want.b}`);
  assert.ok(await f.evaluate(() => APP.D.ev.every((e) => e.p.a.id === e.team + e.num)));
  ok('picking a rally plays that one, with the right player on every touch');
  await f.locator('body').press('Escape');
  if (await p.locator('dialog.replay').count()) await f.locator('body').press('Escape');
  await p.waitForSelector('dialog.replay', { state: 'detached' });

  // From a stat: the clips behind it, starting at the attack on screen.
  await p.evaluate(() => { location.hash = '#/attackers/7'; });
  await p.waitForSelector('.maps .route');
  const row = await p.evaluate(() => { const r = VB.app.rows().filter((x) => x.a.num === '7' && x.a.type === 'Go').sort(VB.stats.order); VB.watch(r, 'Go'); return { n: r.length, rally: r[0].a.rally, t: r[0].a.t }; });
  await p.locator('.watch-head button', { hasText: 'Watch in 3D' }).click();
  f = await viewer(p);
  await f.evaluate(() => document.querySelector('#play.on')?.click());
  const r = sample[row.rally[0]];
  assert.equal(await f.locator('#title').textContent(), `Set ${r.set}, ${r.a}–${r.b}`);
  await f.locator('#open').click();
  assert.ok(await f.locator('#rows button').count() <= row.n);
  assert.equal(await f.locator('#fend').inputValue(), 'only');
  ok('the clips behind a stat open in 3D at that attack');

  // Set speed: from the file's own times, and only while the set is up.
  const pace = await f.evaluate((hit) => { const D = APP.D; const e = D.ev.find((x) => x.i === hit); const s = D.sets.find((x) => Math.abs(x.t1 - e.t) < 0.01); APP.draw((s.t0 + s.t1) / 2, 'tv'); return { shown: s.t1 - s.t0, sec: s.sec, mph: s.mph, m: s.m, text: document.querySelector('#speed').textContent, up: !document.querySelector('#speed').hidden, off: (APP.draw(D.from, 'tv'), document.querySelector('#speed').hidden) }; }, row.rally[1]);
  const [set, hit] = [r.hits[row.rally[1] - 1], r.hits[row.rally[1]]];
  assert.ok(Math.abs(pace.sec - (hit.t - set.t)) < 0.001, JSON.stringify(pace));
  assert.ok(Math.abs(pace.shown - pace.sec) < 0.02, `the ball is in the air for ${pace.shown} s, the label says ${pace.sec}`);
  assert.ok(Math.abs(pace.mph - (pace.m / pace.sec) * 2.23694) < 0.01 && pace.up && pace.off);
  assert.match(pace.text, /^\d\.\d\d s · \d+ mphGo set, hands to hitter · calculated$/);
  await shot(p, '3d-speed');
  ok(`set speed is hands to hitter from the file: ${pace.text.split('Go')[0]}`);
  await ctx.close();
}

async function fromFiles() {
  const { ctx, p } = await start('files');
  const dir = path.join(tmp, 'stats');
  fs.mkdirSync(dir);
  const file = (x) => { const f = path.join(dir, `2026-10-17_900001_MADE-UP.${x}`); fs.writeFileSync(f, fixture[x](VB, 'sample-m1', {}), 'latin1'); return f; };
  const bring = async (files) => {
    await p.evaluate(() => { location.hash = '#/film'; });
    const [c] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.page-head .btn', { hasText: 'Import stats file' }).click()]);
    await c.setFiles(files);
    await p.waitForSelector('.dialog .btn.primary');
    if (/already/i.test(await p.locator('.dialog').textContent())) { await p.locator('.dialog-foot .primary').click(); await p.waitForSelector('.dialog .codes'); }
    await p.locator('.dialog-foot .primary').click();
    await p.waitForSelector('.room');
    await p.evaluate(() => { location.hash = '#/film'; });
    await p.waitForSelector('.match');
  };
  await bring([file('xml')]);
  assert.equal(await p.locator('button', { hasText: 'Watch in 3D' }).count(), 0);
  await p.locator('.match-act button[aria-label^="More"]').click();
  await p.locator('.menu button', { hasText: 'Watch in 3D' }).click();
  assert.match(await p.locator('.dialog').textContent(), /needs every touch, which is in the \.dvw/);
  await p.keyboard.press('Escape');
  ok('a match from an .xml alone says why it has no 3D view');

  await bring([file('dvw')]);
  await p.locator('button', { hasText: 'Watch in 3D' }).click();
  const f = await viewer(p);
  await f.evaluate(() => document.querySelector('#play.on')?.click());
  const first = await f.evaluate(() => { const s = APP.D.sets[0]; if (s) APP.draw((s.t0 + s.t1) / 2, 'tv'); return s ? document.querySelector('#speed').textContent : null; });
  if (first) assert.match(first, /No exact time in this file/);
  assert.match(await f.locator('#about').textContent(), /only has whole seconds.*court zones and not exact spots/s);
  await shot(p, '3d-zones');
  ok('a .dvw alone, coded by zone, still plays, and claims no set speed');
  await f.locator('#close').click();
  await p.waitForSelector('dialog.replay', { state: 'detached' });

  // Colors, and a round trip through an exported match.
  await p.locator('.match-act button[aria-label^="More"]').click();
  await p.locator('.menu button', { hasText: 'Match details' }).click();
  await p.locator('.swatches input').first().fill('#3a1d7a');
  await p.locator('.dialog-foot .primary').click();
  await p.waitForSelector('.dialog', { state: 'detached' });
  const trip = await p.evaluate(async () => {
    const m = [...VB.store.data.matches.values()].find((x) => x.source);
    const color = VB.replay.pack(m).teams.A.colors.main;
    const saved = JSON.parse(JSON.stringify(VB.store.backup(m.id)));
    const n = VB.store.ralliesOf(m.id).rallies.length;
    await VB.store.deleteMatch(m.id);
    const gone = !VB.store.ralliesOf(m.id);
    await VB.store.restore(saved);
    return { color, n, gone, back: VB.store.ralliesOf(m.id).rallies.length, linked: VB.store.attacksOf(m.id).every((a) => a.rally) };
  });
  assert.equal(trip.color, '#3a1d7a');
  assert.ok(trip.gone && trip.n > 60 && trip.back === trip.n && trip.linked, JSON.stringify(trip));
  ok('team colors carry over, and rallies go with a deleted, exported or restored match');

  // A sample added before the app kept rallies gets them on the next visit.
  await p.evaluate(async () => {
    await VB.store.saveRallies('sample-m1', null);
    await VB.store.put('attacks', ...VB.store.attacksOf('sample-m1').map(({ rally, ...a }) => ({ ...a, note: 'mine' })));
  });
  await p.goto('about:blank');
  await p.goto(URL_);
  await p.waitForSelector('.match');
  assert.ok(await p.evaluate(() => VB.store.ralliesOf('sample-m1') && VB.store.attacksOf('sample-m1').every((a) => a.rally && a.note === 'mine')));
  ok('an older copy of the sample is topped up without losing changes');
  await ctx.close();
}

Promise.all([fromSample(), fromFiles()]).then(() => {
  assert.deepEqual(errors.filter((e) => !/GPU stall|swiftshader/i.test(e)), []);
  ok('no page errors');
}).catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(); }, 300));
