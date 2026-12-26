/*
 * Drives the set tracker in Chromium with the two computer-drawn practice films in sample/, whose sets are known.
 *   node volleyball/test/aim.cjs [read | end | two | ways | keep | drill | live | clock | pages]     one part, or all of them one after the other
 * Needs Playwright.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const URL_ = 'file://' + path.join(__dirname, '../index.html');
const FILM = (n) => path.join(__dirname, '../sample', n);
const errors = [];
const ok = (v, what) => { assert.ok(v, what); console.log('ok  ' + what); };
const same = (a, b, what) => { assert.deepEqual(a, b, what); console.log('ok  ' + what); };

async function open(b, size = { width: 1280, height: 800 }) {
  const p = await (await b.newContext({ viewport: size, acceptDownloads: true })).newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Headless Chromium cannot show the native picker, so use the plain file input path.
  await p.addInitScript(() => { delete window.showOpenFilePicker; Object.getPrototypeOf(window).showOpenFilePicker = undefined; });
  await p.goto(URL_ + '#/settracker');
  await p.waitForSelector('.page-head');
  return p;
}
const film = (p) => p.waitForFunction(() => { const v = document.querySelector('.aiming video'); return v && v.readyState > 1; });
const add = async (p, file) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Add a clip' }).click()]); await c.setFiles(file); await p.waitForSelector('dialog.aiming'); await film(p); };
const field = (p, name) => p.locator('.aim-field').filter({ has: p.locator('span', { hasText: new RegExp(`^${name}$`) }) }).locator('select');
const big = (p) => p.locator('.aim-score .aim-big').innerText().then((t) => t.replace(/\s+/g, ''));
const at = async (p, t) => { await p.evaluate((x) => { const v = document.querySelector('.aiming video'); v.pause(); v.currentTime = x; }, t); await p.waitForTimeout(350); };
// Clicks the court lines where the sample has them. Answers the ones that are not in the picture.
async function lines(p, camera, marks) {
  await p.getByRole('button', { name: camera === 'side' ? 'Beside the net' : 'Behind the end line', exact: true }).click();
  const label = await p.evaluate((c) => Object.fromEntries([...VB.lens.SPOTS[c], ...VB.lens.NET[c]].map((s) => [s.label, s.id])), camera);
  const asked = [];
  for (let i = 0; i < 14; i++) {
    const q = (await p.locator('.floor-say strong').textContent()).replace('Click the ', '');
    if (!label[q]) break;
    asked.push(label[q]);
    const m = marks[label[q]];
    if (!m) { await p.locator('.floor-bar button', { hasText: 'Not in the picture' }).click(); continue; }
    const box = await p.locator('.floor-svg').boundingBox();
    await p.mouse.click(box.x + m[0] * box.width, box.y + m[1] * box.height);
  }
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.locator('.floor-bar button', { hasText: 'Done' }).click();
  return asked;
}
const read = async (p) => { await p.getByRole('button', { name: 'Read the clip' }).click(); await p.waitForSelector('.aim-foot', { timeout: 90000 }); };
const mine = (p) => p.evaluate(() => { const c = VB.aimroom.clips().find((x) => !x.id.startsWith('sample')); return { ...c, rows: VB.aimroom.rowsOf(c).map((r) => ({ id: r.set.id, t: r.t, call: r.call, type: r.type, check: r.check, x: r.r && r.r.x, d: r.r && r.r.d, sec: r.r && r.r.sec })) }; });
// Where the balls of the two sample films really went, from the drawing of them: metres along the net and off it, at the height of the target.
const TRUE = [
  [[-0.31, 0.65], [1.26, 1.49], [-0.07, 0.6], [0.47, 0.72], [0.54, 0.81], [0.92, 0.85], [0.3, 0.86], [0.74, 1.13], [0.44, 1.01], [-0.06, 0.63], [1.16, 0.87], [0.65, 0.9]],
  [[0.21, 0.64], [0.68, 0.87], [4.61, 0.89], [8.26, 1.14], [0.82, 0.86], [0.63, 0.83], [4.88, 0.95], [8.53, 1.03], [0.78, 0.82], [0.77, 1.1], [4.52, 0.84], [8.4, 1.18]],
];
const inches = (r, [x, d]) => [Math.abs(r.x - x) / 0.0254, Math.abs(r.d - d) / 0.0254];
const most = (l, k) => Math.ceil(Math.max(...l.map((o) => o[k])));
const known = (p, i) => p.evaluate((k) => { const c = VB.SAMPLE_SETS.clips[k]; return { marks: c.video.court[0].marks, rows: VB.aimroom.rowsOf(c).map((r) => ({ t: r.t, call: r.call, type: r.type, x: r.r.x, d: r.r.d })), n: c.sets.length }; }, i);

const PARTS = {
  // Setters who rotate, a target for one hitter, and the challenges, on the sample from behind the end line.
  async drill(b) {
    const p = await open(b, { width: 1440, height: 900 });
    const rows = () => p.evaluate(() => { const g = VB.aimroom.gameOf(VB.aimroom.clips().find((x) => x.id === 'sample-sets-end')); return { nums: g.rows.map((r) => r.num), hits: g.rows.map((r) => r.hit), types: g.rows.map((r) => r.type), calls: g.rows.map((r) => r.call), w: g.rows.map((r) => r.T.w), rounds: g.rounds.map((o) => [o.num, o.make, o.done]) }; });
    const was = await rows();
    // Saving takes a moment. Reads until it is as it should be, or gives what it found.
    const settle = async (test) => { let r; for (let i = 0; i < 25; i++) { r = await rows(); if (test(r)) break; await p.waitForTimeout(120); } return r; };
    await p.locator('.aim-clip', { hasText: 'Mixed drill' }).getByRole('button', { name: 'Watch the count' }).click();
    await film(p);
    await p.locator('.aim-drill > summary').click();
    await p.getByLabel('Add a setter').selectOption('4');
    same((await settle((r) => r.nums[5] === '4')).nums.slice(5).join(), '4,4,4,4,4,8,8', 'the next setter comes in after five balls');
    await field(p, 'The next setter comes in').selectOption('3');
    same((await settle((r) => r.nums[3] === '4')).nums.join(), '8,8,8,4,4,4,8,8,8,4,4,4', 'or after three');
    // Somebody took one ball too many: said once, and the turns go on from there.
    await at(p, 0);
    await p.locator('.aim-item .aim-go').nth(3).click();
    await p.locator('.aim-item.on').getByLabel('Setter').selectOption('8');
    same((await settle((r) => r.nums[4] === '8')).nums.join(), '8,8,8,8,8,8,4,4,4,8,8,8', 'a turn put right goes on from there');
    await p.getByRole('button', { name: 'Only this one' }).click();
    same((await settle((r) => r.nums[4] === '4')).nums.join(), '8,8,8,8,4,4,8,8,8,4,4,4', 'or for that set alone');
    ok((await p.locator('.aim-score .aim-others').innerText()).includes('#4'), 'the other setter’s count stands under it');

    // Two outside hitters for the 4 and Go, and a target for one of them.
    await p.locator('.aim-more:not(.aim-drill) > summary').click();
    for (const n of ['2', '11']) { await p.getByLabel('Hitter for Go set').selectOption(n); await p.waitForTimeout(150); }
    const two = await settle((r) => r.hits.includes('11'));
    same(two.hits.filter((_, i) => two.types[i] === 'Go'), ['2', '11', '2', '11'].slice(0, two.types.filter((t) => t === 'Go').length), 'two hitters take turns');
    ok(two.hits.every((n, i) => (two.types[i] === 'Go') === !!n), 'and only on their kind of set');
    await p.getByRole('button', { name: 'Change the target' }).click();
    await field(p, 'Target for').selectOption('Go');
    await p.getByLabel('Target for which hitter').selectOption('11');
    await field(p, 'Along the net').selectOption({ label: "1'0\"" });
    const own = await settle((r) => r.w.some((w) => Math.abs(w - 0.3048) < 0.01));
    ok(own.w.every((w, i) => (own.hits[i] === '11') === Math.abs(w - 0.3048) < 0.01), 'a hitter’s own target is used for their sets only');
    await p.getByRole('button', { name: 'Same as everyone' }).click();
    same((await settle((r) => r.w.join() === two.w.join())).w, two.w, 'and can be taken back');
    await p.getByRole('button', { name: 'Close the target' }).click();

    // Challenges, each setter their own.
    const game = p.locator('.aim-field').filter({ has: p.locator('span', { hasText: /^Challenge$/ }) });
    await game.locator('select').selectOption('first');
    await p.getByLabel('How many makes').fill('3');
    await p.getByLabel('How many makes').dispatchEvent('change');
    const first = await settle((r) => r.rounds.length > 1);
    ok(first.rounds.length >= 2 && first.rounds.every(([, make, done]) => done === (make === 3)), `first to 3 (${first.rounds.map((o) => o.join(' ')).join(', ')})`);
    ok(await p.locator('.aim-rounds li').count() === first.rounds.length, 'the rounds are listed');
    await at(p, 40);
    ok(/First to 3/.test(await p.locator('.aim-score .aim-game').innerText()), 'and the score says how far they are');
    await game.locator('select').selectOption('shrink');
    const small = await settle((r) => r.w.some((w, i) => w < was.w[i] * 0.8));
    ok(small.w[0] === was.w[0] && small.w.every((w, i) => w <= was.w[i]) && small.w.some((w, i) => w < was.w[i] * 0.8), `a target that shrinks after every make (from ${was.w[0].toFixed(2)} m to ${Math.min(...small.w).toFixed(2)} m)`);
    await p.keyboard.press('Escape');
    await p.waitForSelector('dialog.aiming', { state: 'detached' });
    ok(await p.getByRole('heading', { name: 'Challenges' }).isVisible() && await p.getByRole('heading', { name: 'By hitter' }).isVisible(), 'the page has the challenges and the hitters');
    same((await p.locator('.aim-challenges tbody tr').count()), small.rounds.length, 'every round is in the table');
    await p.getByLabel('Hitter', { exact: true }).selectOption('11');
    ok(/^\d+\/2$/.test((await p.locator('.aim-big').first().innerText()).replace(/\s+/g, '')), 'the page can be read for one hitter');
    // A backup and a reload keep all of it.
    await p.reload();
    await p.waitForSelector('.aim-clip');
    same(await rows(), small, 'and it is all still there after opening the app again');
  },

  // The live count, with a film played as if it were the camera.
  async live(b) {
    const p = await open(b, { width: 1440, height: 860 });
    await p.getByRole('button', { name: 'Count live' }).first();
    await p.goto(URL_ + '#/practice');
    await p.getByLabel('Seconds late').last().fill('4');
    await p.getByLabel('Seconds late').last().dispatchEvent('change');
    await p.getByRole('button', { name: 'Try it with a film' }).click();
    const [c] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Choose a film' }).click()]);
    await c.setFiles(FILM('setting-beside-the-net.mp4'));
    await p.waitForSelector('.late-side:not([hidden])');
    ok(await p.getByText('Set. The camera has to stay where it is.').isVisible(), 'a sample film brings its court lines');
    ok(await p.evaluate(() => !VB.store.kv.practiceCourt), 'and leaves the lines of the real camera alone');
    await field(p, 'Set').selectOption('Go');
    await p.getByLabel('Add a setter').selectOption('4');
    await field(p, 'The next setter comes in').selectOption('2');
    await p.getByRole('button', { name: 'Start counting' }).click();
    const now = () => p.evaluate(() => { const x = VB.views.practice.now.counter; const L = VB.views.practice.now.late; const cam = document.querySelector('.late-cam'); return { by: cam.currentTime - (L.shown + L.delay), long: cam.duration, n: x.rows.length, rate: x.rate, rows: x.rows.map((r) => ({ t: r.t, call: r.call, num: r.num, x: r.r && r.r.x, d: r.r && r.r.d })) }; });
    await p.waitForFunction(() => VB.views.practice.now.counter.rows.length >= 1, null, { timeout: 25000 });
    await p.locator('.aim-shout.live').waitFor({ timeout: 2500 });
    ok(true, 'the first set is called while the film runs');
    await p.waitForFunction(() => VB.views.practice.now.counter.rows.length >= 3, null, { timeout: 30000 });
    const got = await now();
    // Which sets of the film those are is told by when they were.
    const truth = await known(p, 0);
    const went = got.rows.map((r) => { const at = (r.t + got.by + 2 * got.long) % got.long; return TRUE[0][truth.rows.findIndex((q) => Math.abs(q.t - at) < 0.7)] || [99, 99]; });
    const far = got.rows.map((r, i) => inches(r, went[i]));
    // A film played as a camera on a busy computer hands over pictures with uneven times, so one can land far off: the middle one is held to it.
    const typical = [0, 1].map((k) => far.map((o) => o[k]).sort((a, b) => a - b)[far.length >> 1]);
    ok(typical[0] < 12 && typical[1] < 3 && far.every(([x]) => x < 60), `they land about ${Math.ceil(typical[0])} in along the net and ${Math.ceil(typical[1])} in off it from where the ball went, ${most(far, 0)} in at most (${got.n} sets, ${Math.round(got.rate)} pictures a second)`);
    same(got.rows.map((r) => r.num).slice(0, 3).join(), '8,8,4', 'the setters take turns');
    same(await p.locator('.aim-strip button').count(), got.n, 'the last sets stand along the bottom');
    ok(await p.evaluate(() => { const r = VB.views.practice.now.counter.rows.slice(-10); const l = [...document.querySelectorAll('.aim-strip button')]; return l.length === r.length && l.every((b, i) => b.classList.contains('unsure') === !!r[i].check); }), 'and those that could go either way are marked');
    await p.keyboard.press('c');
    ok(await p.locator('.aim-score').innerText().then((t) => t.includes('Paused')), 'the count can be paused');
    await p.locator('.aim-strip button').first().click();
    await p.getByRole('menuitem', { name: 'Miss' }).or(p.getByRole('menuitemradio', { name: 'Miss' })).or(p.getByRole('menuitemcheckbox', { name: 'Miss' })).first().click();
    await p.waitForTimeout(200);
    same((await now()).rows[0].call, 'miss', 'a call can be put right during the drill');
    await p.keyboard.press('u');
    await p.waitForTimeout(200);
    same((await now()).n, got.n - 1, 'and the last one taken back');
    await p.mouse.move(400, 300); await p.mouse.move(420, 320);
    await p.getByRole('button', { name: 'Finish the count' }).click();
    await p.getByRole('button', { name: 'See every set' }).click();
    await film(p);
    const saved = await p.evaluate(async () => { const x = VB.aimroom.clips().find((q) => q.live); const f = await VB.media.file(x.video); const v = document.querySelector('.aiming video'); return { sets: x.sets.map((q) => q.t0), mb: f.size / 1e6, secs: v.duration, w: v.videoWidth }; });
    ok(saved.mb > 0.2 && saved.w === 960 && saved.secs > saved.sets[saved.sets.length - 1] && saved.secs < got.n * 6 + 4, `film of just the sets is kept (${saved.secs.toFixed(0)} s, ${saved.mb.toFixed(1)} MB)`);
    // The saved film shows what was counted: read as a clip it gives the same sets.
    const before = await p.evaluate(() => VB.aimroom.rowsOf(VB.aimroom.clips().find((q) => q.live)).map((r) => ({ t: r.t, x: r.r.x, d: r.r.d })));
    await p.getByRole('button', { name: 'Read again' }).click();
    await p.waitForFunction(() => document.querySelector('.aiming .scan-bar'));
    await p.waitForSelector('.aim-foot', { timeout: 60000 });
    const after = await p.evaluate(() => VB.aimroom.rowsOf(VB.aimroom.clips().find((q) => q.live)).filter((r) => r.r).map((r) => ({ t: r.t, x: r.r.x, d: r.r.d })));
    // From this side one set can be 17 in off along the net on a clean film, and this one is packed smaller: what counts is that it is the same balls.
    const again = before.map((r, i) => { const q = after.find((o) => Math.abs(o.t - r.t) < 0.3); return q ? inches(q, went[i]) : [99, 99]; });
    ok(after.length === before.length && again.every(([x, d], i) => x < Math.max(24, far[i][0] + 12) && d < 4), `and reading that film finds the same sets in it, within ${most(again, 0)} in and ${most(again, 1)} in of where the balls went (${before.length} and ${after.length} sets)`);
  },

  // A drill planned from the misses, counted against the clock with a film as the camera.
  async clock(b) {
    const p = await open(b, { width: 1440, height: 860 });
    await p.getByRole('navigation', { name: 'Set tracker' }).getByRole('link', { name: 'Next drill' }).click();
    await p.waitForSelector('.aim-next');
    const plan = await p.evaluate(() => [...document.querySelectorAll('.aim-next table tbody tr')].map((r) => [...r.children].slice(0, 3).map((c) => c.innerText.trim())));
    ok(plan.length > 0 && plan.reduce((n, r) => n + +r[1], 0) === 30, `30 balls are planned: ${plan.map((r) => `${r[1]} of the ${r[0]}, make ${r[2]}`).join('; ')}`);
    await p.getByRole('button', { name: 'Count it live' }).first().click();
    await p.waitForSelector('.late-start');
    ok(/The next count uses the drill you planned for #8/.test(await p.locator('.late-count').innerText()), 'the plan goes along to the practice screen');
    await p.waitForSelector('dialog.late[open]'); // it goes for the camera at once, and there is none here
    await p.waitForTimeout(500);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.querySelector('dialog.late[open]'));
    errors.length = 0;
    await p.getByRole('button', { name: 'Try it with a film' }).click();
    const [c] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Choose a film' }).click()]);
    await c.setFiles(FILM('setting-beside-the-net.mp4'));
    await p.waitForSelector('.late-side:not([hidden])');
    ok(/make/.test(await p.locator('.aim-plan').innerText()), 'and stands in the drill');
    await p.getByLabel('Add a setter').selectOption('4');
    await p.getByLabel('Challenge', { exact: true }).selectOption('clock');
    await p.getByLabel('How many seconds').fill('10');
    await p.getByLabel('How many seconds').dispatchEvent('change');
    ok(await p.getByLabel('Sound a buzzer when the time is up').isChecked(), 'a buzzer is on, with a switch to turn it off');
    ok(await field(p, 'The next setter comes in').count() === 0, 'against the clock nobody counts balls to change over');
    await p.getByRole('button', { name: 'Start counting' }).click();
    const board = p.locator('.aim-score.live');
    same(await board.locator('.aim-clock').innerText().then((t) => t.replace(/\s+/g, ' ')), '0:10 Starts with the first set', 'the clock waits for the first ball');
    await p.waitForFunction(() => /0:0\d/.test(document.querySelector('.aim-score.live .aim-clock').textContent), null, { timeout: 25000 });
    ok(true, 'and runs once it has left the hands');
    const over = await (await p.waitForFunction(() => { const e = document.querySelector('.aim-shout.live:not([hidden])'); return e && /^Time/.test(e.textContent) && e.innerText; }, null, { timeout: 25000 })).jsonValue();
    ok(/makes? in 10 s/.test(over) && /#4.* is next/.test(over), `when the time is up it says so, and who is next: ${over.replace(/\s+/g, ' ')}`);
    ok(/#4/.test(await board.locator('.aim-up').innerText()), 'the board waits for the next setter');
    await p.waitForFunction(() => { const x = VB.views.practice.now.counter; return x.rows.some((r) => r.num === '4'); }, null, { timeout: 25000 });
    const live = await p.evaluate(() => VB.views.practice.now.counter.rounds.map((o) => [o.num, o.make, o.n]));
    ok(live[0][0] === '8' && live[1][0] === '4' && live[0][2] >= 2 && live[0][2] <= 4, `each has a clock of their own: ${live.map(([n, m, k]) => `#${n} ${m} of ${k}`).join(', ')}`);
    // A break, which the kept film leaves out.
    const had = await p.evaluate(() => VB.views.practice.now.counter.rows.length);
    await p.keyboard.press('c');
    await p.waitForTimeout(5000);
    await p.keyboard.press('c');
    await p.waitForFunction((n) => VB.views.practice.now.counter.rows.length > n, had, { timeout: 25000 });
    await p.waitForTimeout(1500);
    await p.mouse.move(400, 300); await p.mouse.move(420, 320);
    await p.getByRole('button', { name: 'Finish the count' }).click();
    await p.getByRole('button', { name: 'See every set' }).click();
    await film(p);
    const saved = await p.evaluate(() => { const x = VB.aimroom.clips().find((q) => q.live); const g = VB.aimroom.gameOf(x); return { rounds: g.rounds.map((o) => [o.num, o.make, o.n]), film: x.sets.map((q) => q.t0), real: x.sets.map((q) => q.real), until: x.until }; });
    const gaps = (l) => l.slice(1).map((t, i) => t - l[i]);
    ok(saved.rounds[0].join() === live[0].join() && gaps(saved.real).every((g, i) => g >= gaps(saved.film)[i] - 0.05) && gaps(saved.real).some((g, i) => g > gaps(saved.film)[i] + 0.5) && saved.until > saved.real[saved.real.length - 1], 'the film has the break cut out, and the clock still goes by the real time');
    await at(p, saved.film[0] + 0.1);
    ok(/0:10/.test(await p.locator('.aim-score .aim-clock').innerText()), 'the clock runs over the saved film too');
  },

  // What many sets add up to, from the sample of 40 sets, which was drawn with a tell and a setter who tires.
  async pages(b) {
    const p = await open(b);
    const tab = async (name) => { await p.getByRole('navigation', { name: 'Set tracker' }).getByRole('link', { name }).click(); await p.waitForFunction((n) => { const a = document.querySelector('nav.tabs .on'); return a && a.textContent === n; }, name); };
    const main = () => p.locator('main').innerText();
    const close = async (cls) => { await p.locator(`dialog.${cls} [aria-label="Close"]`).click(); await p.waitForFunction((c) => !document.querySelector(`dialog.${c}`), cls); };
    await tab('Next drill');
    const plan = await p.evaluate(() => [...document.querySelectorAll('.aim-next table tbody tr')].map((r) => [...r.children].map((c) => c.innerText.trim())));
    same(plan.reduce((n, r) => n + +r[1], 0), 30, `the next drill has 30 balls: ${plan.map((r) => `${r[1]} ${r[0]}s, make ${r[2]}`).join('; ')}`);
    ok(plan.length > 1 && plan.every((r) => { const [a, n] = r[3].match(/\d+/g).map(Number); return +r[2] / +r[1] > a / n && +r[2] <= +r[1]; }), 'with a goal above what they make now for each kind');
    await p.getByRole('button', { name: '50', exact: true }).click();
    same(await p.evaluate(() => [...document.querySelectorAll('.aim-next table tbody tr')].reduce((n, r) => n + +r.children[1].innerText, 0)), 50, 'or 50 balls');

    await tab('Same release');
    ok(/The 1 set leaves the hands \d+ in closer to the net/.test(await p.locator('.aim-tell').innerText()), 'over all clips it says which set leaves the hands somewhere else');
    await p.getByLabel('Clip', { exact: true }).selectOption('sample-sets-long');
    await p.waitForFunction(() => document.querySelectorAll('.aim-spotdot').length === 40);
    const tell = await p.locator('.aim-tell').innerText();
    const by = +(tell.match(/The 1 set leaves the hands (\d+) in closer to the net/) || [])[1];
    ok(Math.abs(by - 11) <= 2, `the sample's 1 sets are let go 11 in nearer the net, and it finds that (${by} in)`);
    ok(!/The (Go|5) set leaves/.test(tell) && /cannot be judged/.test(tell), 'the other kinds are left alone, and it says what this camera cannot tell');
    same(await p.locator('.aim-spotdot').count(), 40, 'every set stands on its line');
    await p.getByRole('button', { name: 'See the releases side by side' }).click();
    await p.waitForFunction(() => { const v = [...document.querySelectorAll('.hands video')]; return v.length > 2 && v.every((x) => x.readyState > 1 && !x.paused); }, null, { timeout: 15000 });
    await p.waitForFunction(() => document.querySelector('.hands .time').textContent === 'Release', null, { timeout: 15000 });
    const still = await p.evaluate(() => { const rows = VB.aimroom.rowsOf(VB.aimroom.clips().find((c) => c.id === 'sample-sets-long')); return [...document.querySelectorAll('.hands video')].map((v) => Math.min(...rows.map((r) => Math.abs(r.set.t0 - v.currentTime)))); });
    ok(still.every((x) => x < 0.05), 'side by side they all stop as the ball leaves the hands');
    ok(await p.evaluate(() => [...document.querySelectorAll('.hands-frame')].every((f) => { const v = f.querySelector('video'); const a = v.getBoundingClientRect(); return Math.abs(a.width / a.height - v.videoWidth / v.videoHeight) < 0.02 && a.width > f.clientWidth * 1.5; })), 'cut to the setter, and not stretched');
    await p.getByRole('button', { name: 'Cover the names' }).click();
    same(await p.locator('.hands figcaption strong').allInnerTexts(), ['Set 1', 'Set 2', 'Set 3'], 'the names can be covered');
    ok(await p.getByRole('button', { name: 'Show where it goes' }).isHidden(), 'and then it does not show where they go');
    await p.getByRole('button', { name: 'Show the names' }).click();
    same((await p.locator('.hands figcaption strong').allInnerTexts()).sort(), ['1 set', '5 set', 'Go set'], 'and come back');
    await close('hands');

    await tab('Start and finish');
    const says = await p.locator('.aim-tired .aim-say').first().innerText();
    ok(/the arc is \d+ in lower/.test(says) && /15 of 20 in the target at the start, 10 of 20 at the end/.test(says), `it sees the setter tire: ${says}`);
    same(await p.locator('.aim-tired').first().locator('.aim-col').count(), 40, 'with every set of the session in order');
    await p.locator('.aim-col').nth(5).click();
    await film(p);
    ok(await p.locator('.aim-item.on').count() === 1, 'and each one can be watched');
    await close('aiming');

    await tab('Records');
    await p.evaluate(() => { const them = [...VB.store.data.teams.values()].find((t) => t.name === 'Copper Valley'); VB.app.setScope({ teamId: them.id, matchIds: null }); VB.app.render(); });
    ok(/Ridgeline/.test(await main()) && !/Copper Valley/.test(await main()), 'the board is that of the coach\'s own team, whoever is being scouted');
    const board = await main();
    ok(/BEST STREAK|Best streak/.test(board) && /Best 20 in a row/.test(board) && /Best session/.test(board) && /Most makes in a day/.test(board), 'the board has the records');
    const [streak] = await p.evaluate(() => { let [best, run] = [0, 0]; for (const c of VB.aimroom.clips()) { run = 0; for (const r of VB.aimroom.rowsOf(c)) { run = r.call === 'make' ? run + 1 : 0; best = Math.max(best, run); } } return [best]; });
    same(+(await p.locator('.rec tbody tr').first().locator('strong').innerText()).match(/\d+/)[0], streak, 'the best streak is the longest one there is');
    await p.locator('.rec td button').first().click();
    await film(p);
    await close('aiming');
    await p.emulateMedia({ media: 'print' });
    ok(await p.evaluate(() => { const seen = (q) => [...document.querySelectorAll(q)].some((e) => e.getClientRects().length); return seen('.rec') && !seen('.topbar') && !seen('nav.tabs') && !seen('.page-head') && !seen('.rec-head button'); }), 'only the board is printed');
    same((await p.pdf({ format: 'Letter' })).toString('latin1').match(/\/Type\s*\/Page\b/g).length, 1, 'on one page');
    await p.emulateMedia({ media: 'screen' });
    await p.setViewportSize({ width: 390, height: 800 });
    for (const t of ['Next drill', 'Same release', 'Start and finish', 'Records']) { await tab(t); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${t} fits a phone`); }
  },

  // A coach's own clip from beside the net: lines, target, reading, the count, and every way to correct it.
  async read(b) {
    const p = await open(b);
    const S = await known(p, 0);
    ok(S.n === 12, 'the sample from beside the net has its 12 sets');
    await add(p, FILM('setting-beside-the-net.mp4'));
    ok(await p.getByRole('button', { name: 'Read the clip' }).isDisabled(), 'nothing is read before the court lines are set');
    const asked = await lines(p, 'side', S.marks);
    same(asked.slice(0, 4), ['cl', 'cr', 'tl', 'tr'], 'the net is asked for first, since the corners are often out of the picture');
    const says = await p.locator('.aim-side').innerText();
    ok(/within about [5-9] in along the net and [2-4] in off it/.test(says), 'it says how exact this camera is before reading');
    ok(await p.locator('.aim-hoop').count() === 1, 'the target stands over the film');
    await field(p, 'Set').selectOption('Go');
    await read(p);
    const c = await mine(p);
    same(c.rows.length, 12, 'all 12 sets are found, and nothing else');
    const off = c.rows.map((r, i) => inches(r, TRUE[0][i]));
    ok(off.every(([x, d]) => x < 12 && d < 3), `clicked by hand they land within ${most(off, 0)} in along the net and ${most(off, 1)} in off it of where the balls went`);
    // The count, as the film goes.
    await at(p, c.rows[0].t - 0.3);
    same(await big(p), '0/0', 'nothing is counted before the first ball comes down');
    await at(p, c.rows[4].t + 0.1);
    const makes = c.rows.slice(0, 5).filter((r) => r.call === 'make').length;
    same(await big(p), `${makes}/5`, `after five sets the count says ${makes} of 5`);
    ok((await p.locator('.aim-shout strong').innerText()).toLowerCase() === c.rows[4].call, 'and the call is called out');
    await p.getByRole('button', { name: 'Play or pause (Space)' }).click();
    await p.waitForFunction(() => document.querySelector('.aim-score .aim-big').innerText.replace(/\s+/g, '').endsWith('/6'));
    ok(true, 'it ticks up while the film plays');
    await p.locator('.playbar select').selectOption('sets');
    const [t0, w0] = await p.evaluate(() => [document.querySelector('.aiming video').currentTime, performance.now()]);
    await p.waitForFunction((t) => document.querySelector('.aiming video').currentTime > t, c.rows[6].t + 0.1);
    const ran = await p.evaluate((w) => (performance.now() - w) / 1000, w0);
    ok(ran < c.rows[6].t + 0.1 - t0 - 0.2, 'the time between sets is skipped');
    await p.evaluate(() => document.querySelector('.aiming video').pause());
    // Corrections: a call, a name, a kind, not a set, one it missed.
    const item = (i) => p.locator('.aim-item').nth(i);
    const tally = () => p.locator('.aim-tab').first().innerText().then((t) => +t.replace(/\D/g, ''));
    const count = (k) => p.evaluate((x) => VB.aim.tally(VB.aimroom.rowsOf(VB.aimroom.clips().find((c) => !c.id.startsWith('sample'))))[x], k);
    const miss = c.rows.findIndex((r) => r.call !== 'make');
    const was = await count('make');
    await item(miss).locator('.aim-go').click();
    await p.evaluate(() => document.querySelector('.aiming video').pause());
    same(await p.locator('.aim-item.on').count(), 1, 'the set that is playing is marked in the list');
    await p.keyboard.press('1');
    await p.waitForFunction((n) => document.querySelectorAll('.aim-tab')[1].innerText.includes(String(n)), was + 1);
    same(await count('make'), was + 1, 'key 1 makes it a make');
    ok(/your call/.test(await item(miss).innerText()), 'and the list says whose call it was');
    await item(miss).getByRole('button', { name: 'Not a set' }).click();
    await p.waitForFunction(() => document.querySelectorAll('.aim-item').length === 11);
    same(await tally(), 11, 'one that was no set leaves the count');
    await p.locator('.toast button', { hasText: 'Undo' }).click();
    await p.waitForFunction(() => document.querySelectorAll('.aim-item').length === 12);
    await at(p, c.rows[11].t + 1);
    await p.getByRole('button', { name: 'Add a miss here' }).click();
    await p.waitForFunction(() => document.querySelectorAll('.aim-item').length === 13);
    same([await count('n'), await count('streak')], [13, 0], 'a set it missed is added by hand and ends the streak');
    // The target: everything is counted again as it moves.
    await p.getByRole('button', { name: 'Change the target' }).click();
    const b4 = await count('make');
    await field(p, 'Along the net').selectOption({ label: `1'0"` });
    await field(p, 'Off the net').selectOption({ label: `1'0"` });
    await p.waitForTimeout(200);
    const small = await count('make');
    ok(small < b4, `a smaller target counts fewer makes, ${small} instead of ${b4}`);
    ok((await mine(p)).rows.find((r) => r.id === c.rows[miss].id).call === 'make', 'the coach’s own call stays');
    await p.locator('.aim-board').scrollIntoViewIfNeeded();
    const box = await p.locator('.aim-board').boundingBox();
    const T0 = await p.evaluate(() => VB.aimroom.targetOf('Go'));
    await p.mouse.move(box.x + box.width * 0.11, box.y + box.height * 0.32); await p.mouse.down(); await p.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4, { steps: 5 }); await p.mouse.up();
    await p.waitForTimeout(200);
    ok((await p.evaluate(() => VB.aimroom.targetOf('Go').x)) > T0.x + 1.5, 'the target can be dragged');
    ok(Math.abs((await p.locator('.aim-board').boundingBox()).y - box.y) < 2, 'the panel stays where it is while the target moves');
    const wide0 = await p.evaluate(() => VB.aimroom.targetOf('Go').w);
    const grip = await p.locator('.aim-grip').boundingBox();
    await p.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2); await p.mouse.down(); await p.mouse.move(grip.x + grip.width / 2 + box.width * 0.1, grip.y + grip.height / 2, { steps: 4 }); await p.mouse.up();
    await p.waitForTimeout(200);
    const wide1 = await p.evaluate(() => VB.aimroom.targetOf('Go').w);
    ok(Math.abs(wide1 - wide0 - 1) < 0.12, 'and its corner makes it wider by as much as it is pulled');
    await p.getByRole('button', { name: 'Usual target' }).click();
    // It is all there after coming back.
    await p.keyboard.press('Escape');
    await p.waitForSelector('.aim-count');
    await p.reload();
    await p.waitForSelector('.aim-count');
    same([await count('n'), await count('make')], [13, b4], 'sets, calls and the target are kept');
    ok(await p.locator('.aim-chart .aim-dot').count() >= 12, 'each set is on the chart');
    // Clicking one plays it.
    await p.locator('.aim-dot').last().click();
    await p.waitForSelector('dialog.aiming');
    ok(true, 'a click on the chart opens that set on film');
  },

  // From behind the end line, with more than one kind of set.
  async end(b) {
    const p = await open(b);
    const S = await known(p, 1);
    await add(p, FILM('setting-end-line.mp4'));
    await lines(p, 'end', S.marks);
    await field(p, 'Set').selectOption('mix');
    for (const k of ['31', 'Slide', 'Pipe', 'D']) await p.locator('.aim-kinds button', { hasText: new RegExp(`^${k}$`) }).click();
    await read(p);
    const c = await mine(p);
    same(c.rows.length, S.n, `all ${S.n} sets are found from behind the end line`);
    const off = c.rows.map((r, i) => inches(r, TRUE[1][i]));
    ok(off.every(([x, d]) => x < 4 && d < 14), `within ${most(off, 0)} in along the net and ${most(off, 1)} in off it of where the balls went`);
    same(c.half, 1, 'the setter is on the near half');
    ok(new Set(c.rows.map((r) => r.type)).size >= 3, 'the kinds of set are told apart');
    ok(c.rows.every((r, i) => r.type === S.rows[i].type), 'the same kinds as before');
    // The kind can be put right.
    await p.locator('.aim-item').first().locator('.aim-go').click();
    await p.evaluate(() => document.querySelector('.aiming video').pause());
    await p.locator('.aim-item.on').getByLabel('Kind of set').selectOption('5');
    await p.waitForTimeout(150);
    same((await mine(p)).rows[0].type, '5', 'the kind of a set can be changed');
  },

  // Two phones on one drill: both films are read, lined up by the sets in them, and each set is placed from the two together.
  async two(b) {
    const p = await open(b);
    const S = await p.evaluate(() => { const c = VB.SAMPLE_SETS.clips[1]; return [c.video.court[0].marks, c.second.video.court[0].marks, c.second.sync.off]; });
    await add(p, FILM('setting-end-line.mp4'));
    await lines(p, 'end', S[0]);
    await field(p, 'Set').selectOption('mix');
    for (const k of ['31', 'Slide', 'Pipe', 'D']) await p.locator('.aim-kinds button', { hasText: new RegExp(`^${k}$`) }).click();
    const [f] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Add a second camera' }).click()]);
    await f.setFiles(FILM('setting-mixed-beside.mp4'));
    await p.waitForSelector('.aim-eyes');
    await film(p);
    ok(await p.getByRole('button', { name: 'Read both films' }).isDisabled(), 'the second film needs its own court lines first');
    await lines(p, 'side', S[1]);
    await p.getByRole('button', { name: 'Read both films' }).click();
    await p.waitForSelector('.aim-foot', { timeout: 100000 });
    const c = await mine(p);
    same(c.rows.length, 12, 'all 12 sets are found once');
    ok(Math.abs(c.second.sync.off - S[2]) < 0.04, `the films are lined up by themselves (${c.second.sync.off.toFixed(2)} s apart)`);
    ok(c.sets.filter((x) => x.eyes === 2).length >= 10, `${c.sets.filter((x) => x.eyes === 2).length} of 12 are placed from both cameras`);
    const off = c.rows.map((r, i) => inches(r, TRUE[1][i]));
    ok(off.every(([x, d]) => x < 5 && d < 5), `within ${most(off, 0)} in along the net and ${most(off, 1)} in off it of where the balls went`);
    // The same moment from the other side.
    await p.locator('.aim-eyes button').first().click();
    await film(p);
    await p.waitForTimeout(500);
    await at(p, c.rows[3].t);
    await p.keyboard.press('c');
    await film(p);
    await p.waitForTimeout(500);
    const t = await p.evaluate(() => { const v = document.querySelector('.aiming video'); v.pause(); return v.currentTime; });
    ok(Math.abs(t - c.rows[3].t - c.second.sync.off) < 0.3, `the other camera opens at the same moment (${t.toFixed(2)} s for ${c.rows[3].t.toFixed(2)} s)`);
    same(await p.locator('.aim-score .aim-big').count(), 1, 'with the count over it too');
    await p.getByRole('button', { name: 'Take camera 2 out' }).click();
    await p.waitForTimeout(400);
    ok(!(await mine(p)).second, 'the second film can be taken out again');
  },

  // The film itself: turned by the phone, stopped half way, and in a browser that cannot unpack it.
  async ways(b) {
    const p = await open(b);
    const put = (file) => p.evaluate(() => { document.querySelectorAll('#ff').forEach((x) => x.remove()); const i = document.createElement('input'); i.type = 'file'; i.id = 'ff'; document.body.append(i); }).then(() => p.setInputFiles('#ff', file));
    const go = (o) => p.evaluate(async (opts) => { const f = document.querySelector('#ff').files[0]; const u = URL.createObjectURL(f); const r = await VB.sees.read(f, u, opts).done; return { ...r, frames: r.frames.filter((x) => x.t > 2.0 && x.t < 2.6).map((x) => ({ t: x.t, blobs: x.blobs.filter((q) => q.d > 8) })) }; }, o);
    await put(FILM('setting-beside-the-net.mp4'));
    const plain = await go({ from: 0, to: 4 });
    same(plain.how, 'unpacked', 'the film is unpacked, not played');
    ok(plain.frames.length >= 16 && plain.frames.some((f) => f.blobs.length), 'with the ball in it');
    // A phone held the other way up writes the picture upside down and says so in the file.
    const bytes = fs.readFileSync(FILM('setting-beside-the-net.mp4'));
    const k = bytes.indexOf('tkhd');
    const v = bytes[k + 4];
    const m = k + 8 + (v === 1 ? 32 : 20) + 16; // the nine numbers of the matrix
    [-65536, 0, 0, 0, -65536, 0, 0, 0, 0x40000000].forEach((x, i) => bytes.writeInt32BE(x, m + i * 4));
    const turned = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aim-')), 'turned.mp4');
    fs.writeFileSync(turned, bytes);
    await put(turned);
    const flip = await go({ from: 0, to: 4 });
    let [n, all] = [0, 0];
    plain.frames.forEach((f, i) => f.blobs.forEach((q) => { all++; if (flip.frames[i].blobs.some((z) => Math.hypot(plain.w - q.x - z.x, plain.h - q.y - z.y) < 2.5)) n++; }));
    ok(all > 10 && n > all * 0.85, `a film the phone turned is read the right way up (${n} of ${all} found where they should be)`);
    // Stopped, and played through where the browser cannot unpack.
    await put(FILM('setting-beside-the-net.mp4'));
    ok(await p.evaluate(async () => { const f = document.querySelector('#ff').files[0]; const j = VB.sees.read(f, URL.createObjectURL(f)); setTimeout(() => j.stop(), 300); try { await j.done; return false; } catch (e) { return !!e.stopped; } }), 'reading can be stopped');
    await p.evaluate(() => { window.VideoDecoder = undefined; });
    const played = await go({ from: 0, to: 4 });
    same(played.how, 'played', 'without the means to unpack, the film is played through');
    let near = 0; let any = 0;
    played.frames.forEach((f) => { const g = plain.frames.reduce((a, c) => (Math.abs(c.t - f.t) < Math.abs(a.t - f.t) ? c : a)); f.blobs.forEach((q) => { any++; if (g.blobs.some((z) => Math.hypot(q.x - z.x, q.y - z.y) < 4)) near++; }); });
    ok(any > 6 && near > any * 0.7, `and sees the same ball (${near} of ${any})`);
    await put({ name: 'notes.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a film') });
    ok(await p.evaluate(async () => { const f = document.querySelector('#ff').files[0]; try { await VB.sees.read(f, URL.createObjectURL(f)).done; return false; } catch (e) { return !e.stopped && e.message.length > 5; } }), 'a file that is no film is refused with a reason');
    errors.length = 0; // the browser logs the broken file itself
  },

  // The samples, backups, deleting, and a phone.
  async keep(b) {
    const p = await open(b);
    const cards = () => p.locator('.aim-clip').count();
    same(await cards(), 3, 'the three samples are on the page');
    same(await p.locator('.aim-clip', { hasText: 'Computer-made sample, not real film' }).count(), 3, 'and say that they are computer-made');
    ok(/Clip by clip/.test(await p.locator('main').innerText()), 'with progress from clip to clip');
    // A team without clips of its own: the samples show what the other pages are for, and it is one click back.
    await p.evaluate(async () => { await VB.store.put('workspaces', { id: 'aw', name: 'Harbor' }); VB.app.setScope({ wsId: 'aw', teamId: null, matchIds: null }); VB.app.render(); });
    await p.getByRole('button', { name: 'See those pages with the samples' }).click();
    await p.locator('main .tabs a.on', { hasText: 'Next drill' }).waitFor();
    await p.locator('main .tabs a', { hasText: 'Same release' }).click();
    same(await p.getByLabel('Clip', { exact: true }).inputValue(), 'sample-sets-long', 'a team without clips can see every page filled in by the longest sample');
    await p.getByRole('button', { name: 'Back to Harbor' }).click();
    await p.locator('.aim-start').waitFor();
    same(await p.evaluate(() => VB.app.ws().name), 'Harbor', 'and is one click from its own page again');
    await p.evaluate(() => { VB.app.setScope({ wsId: VB.SAMPLE.workspace.id, teamId: null, matchIds: null }); VB.app.render(); });
    await p.getByLabel('Clip', { exact: true }).selectOption('all');
    await p.getByRole('button', { name: 'How to film it' }).click();
    ok(/Behind the end line/.test(await p.locator('dialog.dialog').innerText()), 'both places to film from are explained');
    await p.keyboard.press('Escape');
    // Another team: nothing of the sample counts there, but it can be looked at.
    await p.evaluate(async () => { await VB.store.put('workspaces', { id: 'ws-other-team', name: 'Harbor 15s' }); await VB.store.put('teams', { id: 'team-harbor-15', wsId: 'ws-other-team', name: 'Harbor 15s', colors: { main: '#135a4c', second: '#0c1f1b' }, roster: [{ num: '7', name: 'T. Quill', pos: 'S' }] }); });
    await p.evaluate(() => { const c = VB.aimroom.samples()[0]; return VB.store.setKV('aim', { targets: { 4: { ...VB.aimroom.targetOf('4'), w: 1.2192 } }, clips: [{ ...structuredClone(c), id: 'clip-harbor-1', wsId: 'ws-other-team', num: '7', video: { ...structuredClone(c.video), id: 'film-harbor-1' } }] }); });
    const json = await p.evaluate(async () => VB.store.fresh());
    ok(json.aim.clips.length === 1 && json.aim.targets['4'], 'clips and targets are in the backup');
    ok(await p.evaluate(async (j) => { await VB.store.deleteWorkspace('ws-other-team'); const gone = VB.store.kv.aim.clips.length === 0; j.aim.clips.push({ id: 'broken' }); j.aim.targets.Go = { x: 'no' }; await VB.store.restore(j); const a = VB.store.kv.aim; return gone && a.clips.length === 1 && a.clips[0].sets.length === 12 && !a.targets.Go && a.targets['4'].w > 1.2; }, json), 'deleting a team takes its clips, and the backup brings them back without the broken ones');
    // Deleting a sample clip keeps it away until the sample is brought back.
    await p.reload(); await p.waitForSelector('.aim-clip');
    await p.locator('.aim-clip').first().getByRole('button', { name: /^More/ }).click();
    await p.locator('.menu button, [role=menuitem]', { hasText: 'Delete' }).click();
    await p.locator('dialog button', { hasText: 'Delete' }).click();
    await p.waitForFunction(() => document.querySelectorAll('.aim-clip').length === 2);
    await p.reload(); await p.waitForSelector('.aim-clip');
    same(await cards(), 2, 'a deleted sample clip stays away');
    await p.setViewportSize({ width: 400, height: 800 });
    await p.waitForTimeout(200);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page fits a phone');
    await p.locator('.aim-clip .btn').first().click();
    await film(p);
    ok(/Computer-made sample/.test(await p.locator('.aiming .watch-head').innerText()), 'the clip itself says it too');
    ok(await p.evaluate(() => { const d = document.querySelector('.aiming'); return d.scrollWidth <= innerWidth + 1 && document.querySelector('.aim-score').getBoundingClientRect().width < 200; }), 'and so does the clip');
  },
};

(async () => {
  const names = process.argv[2] ? [process.argv[2]] : Object.keys(PARTS);
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  for (const n of names) { console.log(`--  ${n}`); await PARTS[n](b); }
  await b.close();
  assert.deepEqual(errors, [], 'no errors in the page');
  console.log('ok  no errors in the page');
})().catch((e) => { console.error(String(e.stack || e).slice(0, 1500), errors); process.exit(1); });
