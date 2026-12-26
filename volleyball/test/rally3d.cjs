/*
 * Checks the 3D view from the coach's side: opening it from a match, from the clips behind a stat, and from an imported file.
 *   node volleyball/test/rally3d.cjs [screenshot-folder] [sample|coach|defense|swap|beside|reel|files|photo|radio]
 * Uses only the invented sample and fixture matches. Needs Playwright.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const fixture = require('./fixture.cjs');

for (const f of ['const', 'geometry', 'rally', 'stats', 'defense']) require(`../js/core/${f}.js`);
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
// The one 3D button under the film, and a choice in its menu.
const in3d = async (p, what) => { await p.locator('.watch .playbar .three').click(); await p.locator('.menu button', { hasText: what }).click(); };
const card = (p, name) => p.locator('.match', { hasText: name });
const shot = (p, name) => SHOTS && p.screenshot({ path: path.join(SHOTS, name + '.png') });

async function fromSample() {
  const { ctx, p } = await start('sample');
  await card(p, 'Ridgeline').getByRole('button', { name: 'Watch in 3D' }).click();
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
  await p.evaluate(() => { VB.app.setScope({ teamId: 'sample-copper', matchIds: null }); location.hash = '#/attackers/7'; });
  await p.waitForSelector('.maps .route');
  const row = await p.evaluate(() => { const r = VB.app.rows().filter((x) => x.a.num === '7' && x.a.type === 'Go').sort(VB.stats.order); VB.watch(r, 'Go'); return { n: r.length, rally: r[0].a.rally, t: r[0].a.t }; });
  await in3d(p, 'Watch in 3D');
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

/* A coach's own work in the viewer: moving players, drawing, saving a video. */
// The film on one side and the same rally in 3D on the other, in step.
async function beside() {
  const { ctx, p } = await start('beside');
  p.setDefaultTimeout(45000);
  await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); VB.watch(VB.stats.enrichAll(VB.store.attacksOf(m.id), m, VB.store.settings().setTypes).slice(0, 4), 'First four'); });
  await p.waitForFunction(() => { const v = document.querySelector('.watch video'); return v && v.readyState > 1; });
  await p.locator('.playbar select').selectOption('loop'); // stay on each clip until told
  await p.locator('.cliplist button').first().click();
  await in3d(p, 'Film and 3D');
  await p.waitForSelector('.pane3d iframe');
  const f = await (await p.$('.pane3d iframe')).contentFrame();
  await f.waitForFunction('window.READY', null, { timeout: 60000 });
  const rows = VB.SAMPLE.attacks.filter((a) => a.matchId === 'sample-m1').slice(0, 4);
  // Paused on contact in two different rallies: the 3D must be on that rally, at that touch.
  for (const a of [rows[0], rows[2]]) {
    await p.evaluate((t) => { const v = document.querySelector('.watch video'); v.pause(); v.currentTime = t; }, a.t);
    await f.waitForFunction(([ri, hi]) => { const { D } = APP; const e = D && D.ev.find((x) => x.i === hi); return e && D.rally === APP.rallies[ri] && Math.abs(APP.t - e.t) < 0.04; }, a.rally);
  }
  await shot(p, '3d-beside');
  ok('paused on a contact, the 3D shows the same rally at the same touch');

  // Rows 2 and 3 are clips from different rallies, so playing on from the end of one means a change of rally.
  await p.locator('.playbar button[aria-label="Next clip"]').click();
  await f.waitForFunction((ri) => APP.D.rally === APP.rallies[ri] && document.querySelector('#busy').hidden, rows[1].rally[0]);
  const off = [];
  for (let i = 0; i < 12; i++) {
    await p.waitForTimeout(120);
    const film = await p.evaluate(() => { const v = document.querySelector('.watch video'); return { t: v.currentTime, at: performance.timeOrigin + performance.now(), on: !v.paused }; });
    const pic = await f.evaluate(() => { const e = APP.D.ev.find((x) => x.exact); return { t: APP.shown.t - e.t + e.file, at: APP.shown.wall }; });
    if (film.on) off.push(Math.abs(pic.t - film.t - (pic.at - film.at) / 1000));
  }
  off.sort((a, b) => a - b);
  // The 3D can only be as current as its last frame, and frames are slow without a graphics card.
  const frame = await f.evaluate(() => new Promise((done) => { let n = 0; const t0 = performance.now(); const go = () => (++n > 8 ? done((performance.now() - t0) / 8000) : requestAnimationFrame(go)); requestAnimationFrame(go); }));
  const typical = off[off.length >> 1];
  assert.ok(off.length > 6 && typical < Math.max(0.08, frame / 2), `typically ${typical} s apart, over ${off.length} looks, with ${frame} s a frame`);
  ok(`while playing, the two stay together (typically ${Math.round(typical * 1000)} ms apart, with ${Math.round(frame * 1000)} ms a frame on this machine)`);

  const paused = () => p.evaluate(() => document.querySelector('.watch video').paused);
  const was = await paused();
  await f.locator('#gl').click();
  await f.locator('body').press(' ');
  await p.waitForFunction((v) => document.querySelector('.watch video').paused !== v, was);
  await p.locator('.pane-bar button').first().click();
  assert.match(await p.locator('.pane-off').textContent(), /0\.1 s/);
  await in3d(p, 'Film only');
  assert.equal(await p.locator('.pane3d').count(), 0);
  ok('keys in the 3D pane work the film, the 3D can be nudged, and film only takes it away');
  await ctx.close();
}

// Real swings against a defense the coach sets up.
async function defense() {
  const { ctx, p } = await start('defense');
  p.setDefaultTimeout(45000);
  await p.evaluate(() => { VB.app.setScope({ teamId: 'sample-copper', matchIds: null }); location.hash = '#/attackers/7'; });
  await p.locator('button', { hasText: 'Test a defense in 3D' }).click();
  const f = await viewer(p);
  const swings = VB.defense.swings(VB.SAMPLE.matches.flatMap((m) => VB.stats.enrichAll(VB.SAMPLE.attacks.filter((a) => a.matchId === m.id), m, VB.DEFAULT_SET_TYPES)).filter((r) => r.num === '7' && r.a.team === 'B'), (id) => VB.SAMPLE.rallies[id]).list;
  const lane = await f.evaluate(() => APP.D.rally.test.swing.lane);
  const mine = swings.filter((s) => s.lane === lane);
  const want = VB.defense.test(mine, VB.defense.SETUPS[0].lanes);
  assert.equal(await f.locator('.dl button').count(), mine.length);
  assert.deepEqual(await f.locator('.keys p:not(.avg) b').allTextContents(), ['open', 'step', 'near'].map((b) => String(want[b].length)));
  const off = await f.evaluate(() => { const { D } = APP; const R = D.rally; return Math.max(...R.fix.map((x) => { const q = D.actors.find((a) => a.id === x.who).at(D.hitAt - 0.2, 'pelvis'); return Math.hypot(q.x + 4.5 - x.x, -q.z - x.y); })); });
  assert.ok(off < 0.3, `someone is ${off.toFixed(2)} m from where the setup has them`);
  await shot(p, '3d-defense');
  ok(`a defense test counts ${mine.length} real swings (${want.open.length} on open floor) and puts all six where the setup says`);

  const chip = f.locator('#moves button[data-slot="middle back"]');
  const at = await chip.boundingBox();
  await p.mouse.move(at.x + 19, at.y + 19);
  await p.mouse.down();
  await p.mouse.move(at.x + 19, at.y - 60, { steps: 4 });
  await p.mouse.up();
  await f.locator('.save input').fill('My six up');
  await f.waitForFunction(() => document.querySelector('#busy').hidden);
  await f.locator('.save button').click();
  await p.waitForFunction(() => (VB.store.kv.defenses || []).length === 1);
  const saved = await p.evaluate(() => VB.store.kv.defenses[0]);
  assert.equal(saved.name, 'My six up');
  assert.ok(VB.defense.valid(saved) && saved.lanes[lane].MB[1] > VB.defense.SETUPS[0].lanes[lane].MB[1] + 0.8);
  await f.locator('.dl button:not(:disabled)').first().click();
  await f.waitForFunction(() => document.querySelector('#play.on') && document.querySelector('#moves').hidden);
  assert.match(await f.locator('#rec').textContent(), /placed by you. Not video/);
  assert.equal(await p.evaluate(() => JSON.stringify(VB.SAMPLE.matches.map((m) => VB.store.ralliesOf(m.id).rallies.filter((r) => r.fix).length))), '[0,0]');
  ok('dragging a defender makes a setup that can be saved, and the match itself is left alone');
  await ctx.close();
}

// The same rally with the ball going to someone else.
async function swap() {
  const { ctx, p } = await start('swap');
  p.setDefaultTimeout(20000);
  // A first ball with a pass, so that there is a real play before the set.
  const index = sample.findIndex((r) => r.hits[1] && r.hits[1].skill === 'R' && r.hits[2] && r.hits[2].skill === 'E' && r.hits[3] && r.hits[3].skill === 'A' && r.hits[3].num !== r.hits[2].num && r.hits.length > 5);
  const before = await p.evaluate(() => JSON.stringify(VB.store.ralliesOf('sample-m1')));
  await p.evaluate((i) => { VB.replay.open(VB.store.data.matches.get('sample-m1'), { start: i }); }, index);
  const f = await viewer(p);
  await f.evaluate(() => { document.querySelector('#play.on')?.click(); APP.draw(APP.D.ev[2].t); });
  const real = await f.evaluate(() => ({ t: APP.D.ev.slice(0, 3).map((e) => e.t), n: APP.D.ev.length, rally: JSON.stringify(APP.D.rally.hits) }));
  const idle = () => f.waitForFunction(() => document.querySelector('#busy').hidden && APP.swap.on && APP.D.rally.swap && APP.D.rally.swap.pick.num === APP.swap.state.num && Math.abs(APP.D.rally.swap.pick.secs - APP.swap.state.secs) < 0.001);
  await f.locator('#oswap').click();
  await idle();
  const now = await f.evaluate(() => ({ t: APP.D.ev.slice(0, 3).map((e) => e.t), n: APP.D.ev.length, end: APP.D.T1 - APP.D.hitAt, who: APP.swap.state.list.map((o) => o.num), real: APP.swap.state.list.filter((o) => o.real).map((o) => o.num) }));
  assert.ok(now.n === 4 && now.end < 0.1 && real.n > 4, JSON.stringify([real, now]));
  assert.ok(now.t.every((t, i) => Math.abs(t - real.t[i]) < 0.03), JSON.stringify([real.t, now.t]));
  assert.deepEqual(now.real, [sample[index].hits[3].num]);
  assert.ok(now.who.length >= 3 && !now.who.includes(sample[index].hits[2].num));
  assert.match(await f.locator('#rec').textContent(), /changed by you. Not video/);
  ok('changing the set plays the real rally up to the setter and stops at the swing');

  const other = f.locator('.who button[aria-pressed=false]').first();
  const num = (await other.locator('b').textContent()).slice(1);
  await other.click();
  await idle();
  const state = () => f.evaluate(() => {
    const { D, swap: { state: s } } = APP;
    const w = D.rally.swap.wall;
    const O = s.team === 'A' ? 'B' : 'A';
    return { hitter: D.ev[3].num, secs: +(D.ev[3].t - D.ev[2].t).toFixed(2), want: s.secs, off: Math.max(...w.list.map((b) => { const x = D.actors.find((a) => a.id === O + s.nums[b.job]).at(D.hitAt, 'pelvis').x + 4.5; return Math.abs((O === 'A' ? x : 9 - x) - b.at); })), there: w.there };
  });
  let q = await state();
  assert.ok(q.hitter === num && Math.abs(q.secs - q.want) < 0.02 && q.off < 0.35, JSON.stringify(q));
  await f.evaluate(() => { document.querySelector('#play.on')?.click(); APP.draw(APP.D.T1); });
  await shot(p, '3d-swap');
  ok(`someone else gets it after the time on the slider, and both blockers are where the estimate says (within ${q.off.toFixed(2)} m)`);

  // Slower leaves nobody late, as fast as it goes leaves someone late.
  const slider = f.locator('.slide input');
  const drag = async (v) => { await slider.evaluate((e, x) => { e.value = x; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, v); await idle(); return state(); };
  q = await drag(2.2);
  assert.ok(q.there === 2 && Math.abs(q.secs - 2.2) < 0.02, JSON.stringify(q));
  assert.equal(await f.locator('.facts .big b').textContent(), 'The block gets there');
  q = await drag(0.3);
  assert.ok(q.there < 2, JSON.stringify(q));
  assert.equal(await f.locator('.facts .late').count(), 2 - q.there);
  const reach = await f.evaluate(() => VB.reach.swings(APP.rallies.map((r, i) => (i === APP.swap.state.i ? APP.swap.state.real : r))).length);
  assert.ok(reach > 100);
  ok('a slower set lets the block get there, a faster one does not');

  await f.locator('.swap .back').click();
  await f.waitForFunction(() => !APP.swap.on && document.querySelector('#busy').hidden && !APP.D.rally.swap);
  assert.equal(await f.evaluate(() => JSON.stringify(APP.D.rally.hits)), real.rally);
  assert.ok(await f.locator('#omove').isVisible() && !(await f.locator('#dt').count()));
  assert.match(await f.locator('#rec').textContent(), /Reconstruction/);
  await f.locator('#oswap').click();
  await idle();
  await f.locator('#next').click();
  await f.waitForFunction((i) => !APP.swap.on && document.querySelector('#busy').hidden && APP.D.rally === APP.rallies[i], index + 1);
  assert.equal(await f.evaluate((i) => JSON.stringify(APP.rallies[i].hits), index), real.rally);
  assert.equal(await p.evaluate(() => JSON.stringify(VB.store.ralliesOf('sample-m1'))), before);
  ok('going back, or on to the next rally, leaves the match as it was');
  await ctx.close();
}

// A reel of a film clip and a 3D clip, written to one file.
async function reel() {
  const { ctx, p } = await start('reel');
  p.setDefaultTimeout(45000);
  await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); VB.watch(VB.stats.enrichAll(VB.store.attacksOf(m.id), m, VB.store.settings().setTypes).slice(0, 3), 'First three'); });
  await p.locator('.watch-head button', { hasText: 'Add to reel' }).click();
  await p.locator('.menu button', { hasText: 'New reel' }).last().click();
  await p.locator('.toast button', { hasText: 'Open reel' }).click();
  await p.waitForSelector('.reel');
  assert.equal(await p.locator('.reel-list li').count(), 3);
  await p.locator('.reel-list li').nth(0).getByRole('button', { name: /Move down/ }).click();
  await p.locator('.reel-list li').nth(2).getByRole('button', { name: /Take out/ }).click();
  await p.locator('.reel-go').nth(1).click();
  await p.locator('.reel-edit .segmented button', { hasText: '3D' }).click();
  await p.locator('.reel-edit input').first().fill('The first point');
  await p.locator('.reel-edit input').first().press('Tab');
  const f = await (await p.waitForSelector('.reel-src iframe')).contentFrame();
  await f.waitForFunction('window.READY', null, { timeout: 60000 });
  const [a, b] = VB.SAMPLE.attacks.filter((x) => x.matchId === 'sample-m1');
  await f.waitForFunction((ri) => APP.D.rally === APP.rallies[ri], a.rally[0]);
  assert.match(await f.locator('#rec').textContent(), /not video/);
  const saved = await p.evaluate(() => VB.store.kv.reels[0]);
  assert.deepEqual(saved.items.map((x) => [x.t, x.as, x.text]), [[b.t, 'film', saved.items[0].text], [a.t, '3d', 'The first point']]);
  ok('clips go from the viewer into a reel, change places, come out, and turn 3D');

  // Short and small, so it can be written here without a graphics card.
  await p.evaluate(async () => {
    VB.reels.SIZES.splice(0, 2, [320, 180]);
    const r = VB.store.kv.reels[0];
    const cut = (x, from, to) => ({ ...x, start: x.t + from, end: x.t + to });
    // A drawing on the film clip and one on the 3D clip, both lying on the floor.
    VB.ink.HOLD = 0.5;
    const [one, two] = r.items;
    const m = VB.store.data.matches.get(one.matchId);
    m.ink = [{ id: 'n1', v: one.videoId, t: one.t - 0.1, marks: [{ k: 'zone', c: '#45c8ff', p: [[0, -9], [9, 9]] }] }];
    const pack = VB.store.ralliesOf(m.id);
    pack.rallies[two.rally[0]].ink = [{ id: 'k1', i: two.rally[1], dt: -0.1, cam: { p: [0, 12, 0.1], at: [0, 0, 0], up: [0, 1, 0], fov: 50, asp: 16 / 9, eye: null }, marks: [{ k: 'zone', c: '#45c8ff', p: [[0, -9], [9, 9]] }] }];
    await VB.store.saveRallies(m.id, pack);
    await VB.reels.save({ ...r, items: [cut(r.items[0], -0.6, 0.4), cut(r.items[1], -0.3, 0.1)] });
    VB.app.render();
  });
  assert.deepEqual(await p.evaluate(() => VB.store.kv.reels[0].items.map((x) => VB.reels.parts(x).map((q) => (q.note ? 'drawing' : 'play')).join())), ['play,drawing,play', 'play,drawing,play']);
  await p.getByRole('button', { name: 'Save video' }).click();
  const [pick] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.reel-save .btn.primary').click()]);
  await pick.setFiles(path.join(__dirname, '../sample/ridgeline-copper-valley.webm'));
  await p.waitForSelector('.reel-save video, .reel-save p:text("could not")', { timeout: 60000 });
  const got = await p.evaluate(async () => {
    const v = document.querySelector('.reel-save video');
    if (!v) return document.querySelector('.reel-save').textContent;
    if (v.readyState < 1) await new Promise((r) => (v.onloadedmetadata = r));
    const c = document.createElement('canvas');
    [c.width, c.height] = [32, 18];
    const g = c.getContext('2d');
    // The seek can be done before the new picture is there, so wait for the picture itself.
    const at = async (t) => { v.currentTime = t; await Promise.all([new Promise((r) => (v.onseeked = r)), new Promise((r) => v.requestVideoFrameCallback(r))]); g.drawImage(v, 0, 0, 32, 18); const d = g.getImageData(12, 5, 8, 6).data; return [0, 1, 2].map((q) => { let n = 0; for (let i = q; i < d.length; i += 4) n += d[i]; return Math.round(n / (d.length / 4)); }); };
    return { secs: v.duration, w: v.videoWidth, title: await at(0.5), film: await at(2.8), drawn: await at(3.25), three: await at(4.1), drawn3: await at(4.45) };
  });
  assert.equal(typeof got, 'object', String(got));
  assert.ok(Math.abs(got.secs - 4.9) < 0.1 && got.w === 320, `${got.secs} s, ${got.w} wide`);
  const far = (x, y) => Math.max(...x.map((n, i) => Math.abs(n - y[i])));
  assert.ok(far(got.title, got.film) > 40 && far(got.film, got.three) > 25, JSON.stringify(got));
  const blue = (x) => x[2] - x[0];
  assert.ok(blue(got.drawn) > blue(got.film) + 30 && blue(got.drawn3) > blue(got.three) + 30, 'no drawing in the video: ' + JSON.stringify(got));
  ok('the reel stops on drawings made on film and in 3D, with the zone on the floor');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('.reel-save a').click()]);
  assert.equal(dl.suggestedFilename(), 'Highlights.mp4');
  ok(`a reel saves as one video: title, film, then 3D, ${got.secs.toFixed(1)} s`);

  // Backups carry reels.
  await p.keyboard.press('Escape');
  const back = await p.evaluate(async () => { const j = JSON.parse(JSON.stringify(VB.store.backup())); await VB.reels.remove(j.reels[0].id); const none = VB.reels.all().length; await VB.store.restore({ ...j, reels: [...j.reels, { id: 1, items: 'x' }] }); return [none, VB.reels.all().length, VB.reels.all()[0].items.length]; });
  assert.deepEqual(back, [0, 1, 2]);
  ok('a backup brings reels back, and leaves damaged ones out');
  await ctx.close();
}

async function coachWork() {
  const { ctx, p } = await start('coach');
  p.setDefaultTimeout(45000);
  const index = 2;
  const open = async () => {
    await p.evaluate((i) => { VB.replay.open(VB.store.data.matches.get('sample-m1'), { start: i }); }, index);
    const f = await viewer(p);
    await f.evaluate(() => document.querySelector('#play.on')?.click());
    return f;
  };
  let f = await open();
  const people = await f.evaluate(() => ({ players: APP.D.actors.length, bench: !!APP.people.bench.parent, officials: !!APP.people.refs.parent }));
  assert.deepEqual(people, { players: 12, bench: true, officials: true });

  // Move someone who is not touching the ball at the attack.
  const at = await f.evaluate(() => { const t = APP.D.ev.find((e) => e.skill === 'A').t; APP.draw(t, 'tv'); return t; });
  await f.click('#omove');
  await f.waitForTimeout(500);
  const id = await f.evaluate((t) => { const e = APP.D.ev.find((x) => x.skill === 'A'); return APP.D.actors.find((a) => a.side !== e.team && /B$/.test(a.p.job) && !a.p.locks.some((l) => t > l[0] && t < l[1])).id; }, at);
  const where = () => f.evaluate((x) => { const q = APP.D.actors.find((a) => a.id === x).at(APP.t, 'pelvis'); return [q.x + 4.5, -q.z]; }, id);
  const was = await where();
  const c = await f.locator(`[data-who="${id}"]`).boundingBox();
  await p.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await p.mouse.down();
  await p.mouse.move(c.x + c.width / 2 + 40, c.y + c.height / 2 + 50, { steps: 5 });
  await p.mouse.up();
  await f.waitForFunction(() => (APP.D.rally.fix || []).length && document.querySelector('#busy').hidden);
  const now = await where();
  assert.ok(Math.hypot(now[0] - was[0], now[1] - was[1]) > 0.5, JSON.stringify([was, now]));
  await shot(p, '3d-move');
  await f.locator('body').press('Escape');
  await f.waitForFunction(() => document.querySelector('#busy').hidden);
  assert.match(await f.locator('#rec').textContent(), /not video/);

  // Draw an arrow on the paused picture.
  await f.waitForTimeout(600);
  await f.evaluate((t) => APP.draw(t, 'end'), at);
  await f.locator('body').press('d');
  const box = await f.locator('#stage').boundingBox();
  await p.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.35, { steps: 6 });
  await p.mouse.up();
  await f.getByRole('button', { name: 'Done' }).last().click();
  await f.waitForFunction(() => (APP.D.rally.ink || []).length);
  const kept = () => p.evaluate((i) => { const r = VB.store.ralliesOf('sample-m1').rallies[i]; return { fix: (r.fix || []).length, ink: (r.ink || []).length }; }, index);
  // The viewer tells the app by message, so give it a moment to arrive.
  await p.waitForFunction((i) => { const r = VB.store.ralliesOf('sample-m1').rallies[i]; return r.fix && r.ink; }, index, { timeout: 5000 });
  assert.deepEqual(await kept(), { fix: 1, ink: 1 });
  await f.locator('#close').click();
  await p.waitForSelector('dialog.replay', { state: 'detached' });
  await p.reload();
  await p.waitForSelector('.match');
  assert.deepEqual(await kept(), { fix: 1, ink: 1 });
  f = await open();
  await f.evaluate((t) => APP.draw(t, 'tv'), at);
  const back = await where();
  assert.ok(Math.hypot(now[0] - back[0], now[1] - back[1]) < 0.05, JSON.stringify([now, back]));
  ok('a moved player and a drawing are saved with the rally, and are there after a restart');

  // One second of the rally as a real video file, kept small so it is quick to make.
  await f.evaluate(() => { APP.cut = 1; APP.sizes.wide = [256, 144]; });
  await f.click('#ofilm');
  await f.uncheck('#fslow');
  await f.uncheck('#fink').catch(() => {});
  await f.click('#fgo');
  await f.waitForSelector('#fdone:not([hidden])', { timeout: 60000 });
  const [d] = await Promise.all([p.waitForEvent('download'), f.click('#fsave')]);
  const out = path.join(tmp, d.suggestedFilename());
  await d.saveAs(out);
  assert.match(d.suggestedFilename(), /\.mp4$/);
  assert.equal(fs.readFileSync(out).toString('latin1', 4, 8), 'ftyp');
  const film = await f.evaluate(() => { const v = document.querySelector('#fout'); return { w: v.videoWidth, h: v.videoHeight, secs: v.duration }; });
  assert.ok(film.w === 256 && film.h === 144 && Math.abs(film.secs - 1) < 0.15, JSON.stringify(film));
  ok(`a rally saves as a video file (${d.suggestedFilename()})`);
  await ctx.close();
}

/* Going to the floor for a ball, the hop after a big point, and one moment as a photo. */
async function photo() {
  const { ctx, p } = await start('photo');
  await card(p, 'Ridgeline').getByRole('button', { name: 'Watch in 3D' }).click();
  const f = await viewer(p);
  await f.evaluate(() => document.querySelector('#play').classList.contains('on') && document.querySelector('#play').click());
  const down = await f.evaluate(async () => {
    for (const i of [13, 14, 16, 20, 22, 29]) {
      await APP.open(i);
      const { D } = APP;
      const a = D.actors.find((x) => x.falls.length);
      if (!a) continue;
      const m = a.falls[0];
      const [hip, hand] = [(t) => a.at(t, 'pelvis').y, (s) => { const h = a.at(m.t, 'hand_' + s); return Math.hypot(h.x - (m.C[0] - 4.5), h.y - m.C[2], h.z + m.C[1]); }];
      let low = 9;
      for (let k = 0; k < a.N * a.nb; k++) if (k % a.nb < 22) low = Math.min(low, a.frames[k * 7 + 1]);
      return { i, before: hip(m.a - 0.1), lowest: Math.min(...[...Array(30)].map((_, k) => hip(m.t + k * 0.05))), after: hip(m.b + 0.5), reach: Math.min(hand('l'), hand('r')), low, own: D.ev.find((e) => e.dive).grade };
    }
    return null;
  });
  assert.ok(down && down.before > 0.7 && down.lowest < 0.35 && down.after > 0.7 && down.reach < 0.3 && down.low > -0.03, JSON.stringify(down));
  ok(`a digger goes to the floor, meets the ball, and gets up again (rally ${down.i})`);
  const hop = await f.evaluate(async () => { for (const i of [13, 14, 16, 20, 22, 29, 48]) { await APP.open(i); const a = APP.D.actors.find((x) => x.hops.length); if (!a) continue; const [t, T] = a.hops[0]; return [a.p.team === APP.D.win, a.at(t + T / 2, 'foot_l').y - a.at(t - 0.02, 'foot_l').y]; } return null; });
  assert.ok(hop && hop[0] && hop[1] > 0.08, JSON.stringify(hop));
  ok('the winners hop together after a long rally');

  await f.evaluate(() => { const e = APP.D.attacks[0]; APP.draw(e.t, 'hit'); });
  await f.locator('#ophoto').click();
  await f.waitForFunction(() => !document.querySelector('#pgo').disabled && document.querySelector('#pshow').width === 960, null, { timeout: 40000 });
  await f.locator('[data-pshape="square"]').click();
  await f.waitForFunction(() => !document.querySelector('#pgo').disabled && document.querySelector('#pshow').width === 675, null, { timeout: 40000 });
  await f.locator('#pgo').click();
  await f.waitForFunction(() => /%/.test(document.querySelector('#ppct').textContent), null, { timeout: 40000 });
  await f.locator('#pstop').click();
  await f.waitForSelector('#psave:visible', { timeout: 40000 });
  const [dl] = await Promise.all([p.waitForEvent('download'), f.locator('#psave').click()]);
  assert.match(dl.suggestedFilename(), /^Ridgeline Copper Valley set \d \d+-\d+ \d+\.\ds\.png$/);
  const png = fs.readFileSync(await dl.path());
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1350, 1350]);
  assert.ok(png.length > 300000);
  await f.locator('#pdone [data-shut]').click();
  assert.ok(await f.evaluate(() => { const c = document.querySelector('#gl'); APP.draw(APP.t); return Math.abs(c.width / c.height - c.clientWidth / c.clientHeight) < 0.02; }), 'the live picture is back to its own shape');
  ok('a moment is saved as a photo, and stopping early keeps what is there');
  await ctx.close();
}

async function fromFiles() {
  const { ctx, p } = await start('files');
  const dir = path.join(tmp, 'stats');
  fs.mkdirSync(dir);
  const file = (x) => { const f = path.join(dir, `2026-10-17_900001_MADE-UP.${x}`); fs.writeFileSync(f, fixture[x](VB, 'sample-m1', {}), 'latin1'); return f; };
  const bring = async (files) => {
    await p.evaluate(() => { location.hash = '#/film'; });
    await p.locator('.btn', { hasText: 'Add match' }).click();
    const [c] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.menu button', { hasText: 'Import stats files' }).click()]);
    await c.setFiles(files);
    await p.waitForSelector('.dialog .codes');
    await p.locator('.dialog-foot .primary').click();
    await p.waitForSelector('.room');
    await p.evaluate(() => { location.hash = '#/film'; });
    await p.waitForSelector('.match');
  };
  await bring([file('xml')]);
  assert.equal(await p.getByRole('button', { name: 'Watch in 3D' }).count(), 0);
  await p.locator('.match-act button[aria-label^="More"]').click();
  await p.locator('.menu button', { hasText: 'Watch in 3D' }).click();
  assert.match(await p.locator('.dialog').textContent(), /needs every touch, which is in the \.dvw/);
  await p.keyboard.press('Escape');
  ok('a match from an .xml alone says why it has no 3D view');

  // The .dvw on its own, so not after the .xml: that would keep the exact times.
  await p.evaluate(() => VB.store.deleteMatch([...VB.store.data.matches.values()].find((x) => x.source).id));
  await bring([file('dvw')]);
  await p.getByRole('button', { name: 'Watch in 3D' }).first().click();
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

// The radio call: the 3D page sends its clock, and the app around it speaks and sends back the words.
async function radio() {
  const { ctx, p } = await start('radio');
  await p.setViewportSize({ width: 460, height: 420 }); // a small picture draws faster, and this one is about words
  await p.addInitScript(require('./voice.cjs'), 'local');
  await p.reload();
  await p.waitForSelector('.match');
  await p.evaluate(() => VB.replay.open(VB.store.data.matches.get('sample-m1'), { start: 1 }));
  let f = await viewer(p);
  assert.equal(await f.locator('#oradio').inputValue(), 'off');
  assert.ok(await f.locator('#say').isHidden() && !(await p.evaluate(() => SAID.length)));
  await f.locator('#oradio').selectOption('both');
  assert.deepEqual(await p.evaluate(() => [VB.call.cfg().voice, VB.call.cfg().words]), [true, true]);
  await f.evaluate((id) => { const b = document.querySelector(id); b.value = b.min; b.oninput(); document.querySelector('#play').click(); }, '#seek');
  await f.waitForFunction(() => !document.querySelector('#say').hidden, null, { timeout: 40000 });
  await shot(p, '3d-radio');
  const lines = await p.evaluate(() => VB.call.onFilm(VB.store.data.matches.get('sample-m1'), VB.store.data.matches.get('sample-m1').videos[0].id)[1].lines);
  const ways = (l) => [l.text, l.short, l.bare].filter(Boolean);
  await p.waitForFunction((ends) => SAID.some((x) => ends.includes(x.text)), lines.filter((l) => l.kind === 'end').flatMap(ways), { timeout: 60000 });
  const said = await p.evaluate(() => SAID.slice());
  const who = lines.flatMap(ways);
  assert.ok(said.length > 2 && said.every((x) => who.includes(x.text) && !x.over), JSON.stringify(said));
  ok(`the 3D view is called too: ${said.length} lines, ending with "${said[said.length - 1].text}"`);
  await f.locator('#oradio').selectOption('setup');
  await p.waitForSelector('dialog.radio-dialog');
  await p.locator('dialog.radio-dialog').getByRole('button', { name: 'Done' }).click();
  assert.equal(await f.locator('#oradio').inputValue(), 'both');
  await f.locator('#oradio').selectOption('words');
  await p.waitForFunction(() => !VB.call.cfg().voice && VB.call.cfg().words);
  await f.locator('#oradio').selectOption('off');
  await f.waitForFunction(() => document.querySelector('#say').hidden);
  await f.locator('body').press('Escape');
  await p.waitForSelector('dialog.replay', { state: 'detached' });
  // Swings tried against a made-up defense are not a real rally, so nobody calls them.
  await p.evaluate(() => { const rows = VB.app.rows(); VB.replay.testDefense(rows.filter((r) => r.a.team === rows[0].a.team), 'Swings'); });
  f = await viewer(p);
  assert.ok(await f.locator('#oradio').isHidden());
  ok('voice and words can be chosen by themselves, and a made-up defense has no call');
  await ctx.close();
}

const parts = { radio, sample: fromSample, coach: coachWork, files: fromFiles, defense, swap, beside, reel, photo };
const only = process.argv[3]; // one part by name, to run them side by side
Promise.all(Object.entries(parts).filter(([k]) => !only || k === only).map(([, run]) => run())).then(() => {
  assert.deepEqual(errors.filter((e) => !/GPU stall|swiftshader/i.test(e)), []);
  ok('no page errors');
}).catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(); }, 300));
