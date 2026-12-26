/*
 * Drives the practice replay screen in Chromium with a made-up camera: a drawn gym with a ball that flies an arc every 2.4 seconds, and
 * a clock in the corner of the picture, so what is on screen can be checked against what the camera saw.
 *   node volleyball/test/practice.cjs
 * Needs Playwright.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const URL_ = 'file://' + path.join(__dirname, '../index.html');
const errors = [];
const ok = (v, what) => { assert.ok(v, what); console.log('ok  ' + what); };

// Runs in the page: the camera. The strip along the top holds the time as 14 black or white squares, a twentieth of a second each step.
function camera() {
  const c = document.createElement('canvas');
  [c.width, c.height] = [960, 540];
  const g = c.getContext('2d');
  const t0 = performance.now();
  const paint = () => {
    const t = (performance.now() - t0) / 1000;
    g.fillStyle = '#3d5a68'; g.fillRect(0, 0, 960, 540);
    g.fillStyle = '#b9804e'; g.fillRect(0, 380, 960, 160);
    g.fillStyle = '#20303a'; g.fillRect(470, 200, 8, 200);
    const u = (t % 2.4) / 1.5; // a flight of a second and a half, then a pause
    if (u < 1) { g.fillStyle = '#f7f3dc'; g.beginPath(); g.arc(90 + 780 * u, 330 - 760 * u * (1 - u), 13, 0, 7); g.fill(); }
    const n = Math.round(t * 20);
    for (let i = 0; i < 14; i++) { g.fillStyle = (n >> i) & 1 ? '#ffffff' : '#000000'; g.fillRect(i * 40, 0, 40, 40); }
  };
  paint();
  setInterval(paint, 33);
  window.camTime = () => (performance.now() - t0) / 1000;
  window.readTime = (el) => {
    const k = document.createElement('canvas'); [k.width, k.height] = [960, 540];
    const q = k.getContext('2d'); q.drawImage(el, 0, 0, 960, 540);
    let n = 0;
    for (let i = 0; i < 14; i++) if (q.getImageData(i * 40 + 20, 20, 1, 1).data[1] > 128) n |= 1 << i;
    return n / 20;
  };
  window.asked = [];
  navigator.mediaDevices.getUserMedia = async (want) => { window.asked.push(want); if (window.refuse) throw new DOMException('no', 'NotAllowedError'); return c.captureStream(30); };
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'a', label: 'Made-up camera' }];
}

(async () => {
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 760 } });
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.addInitScript(camera);
  await p.goto(URL_ + '#/practice');
  await p.waitForSelector('.late-start');
  await p.evaluate(() => VB.store.setKV('reps', []));

  // No camera allowed: it says so and can be tried again.
  await p.evaluate(() => { window.refuse = true; });
  await p.getByLabel('Seconds late').last().fill('4');
  await p.getByLabel('Seconds late').last().dispatchEvent('change');
  await p.getByRole('button', { name: 'Start the camera' }).click();
  await p.getByText('was not allowed to use the camera').waitFor();
  await p.evaluate(() => { window.refuse = false; });
  await p.getByRole('button', { name: 'Try again' }).click();
  ok(await p.evaluate(() => window.asked.length === 2 && window.asked.every((w) => w.audio === false)), 'a refused camera can be tried again, and sound is never asked for');

  await p.waitForSelector('dialog.late.waiting');
  ok(true, 'the live picture shows until the replay starts');
  const lag = async () => { const l = []; for (let i = 0; i < 7; i++) { l.push(await p.evaluate(() => window.camTime() - window.readTime(document.querySelector('dialog.late canvas')))); await p.waitForTimeout(120); } return l.sort((x, y) => x - y)[3]; };
  await p.waitForFunction(() => !document.querySelector('dialog.late').classList.contains('waiting'), null, { timeout: 15000 });
  await p.waitForTimeout(700);
  let l = await lag();
  ok(Math.abs(l - 4) < 0.45, `4 seconds late on the clock in the picture (${l.toFixed(2)})`);

  // The ball's path is found with nothing set up, and without court lines there is no speed.
  await p.waitForFunction(() => VB.views.practice.now.paths.length > 1, null, { timeout: 12000 });
  const paths = await p.evaluate(() => VB.views.practice.now.paths.map((q) => ({ s: q.t1 - q.t0, mph: q.mph || null })));
  ok(paths.every((q) => q.mph == null), 'ball paths are found, and no speed is shown without court lines');

  // One key keeps the rep. A number typed first goes with it.
  await p.keyboard.type('12');
  await p.keyboard.press('s');
  await p.waitForFunction(() => (VB.store.kv.reps || []).length === 1, null, { timeout: 12000 });
  await p.keyboard.press('Backspace');
  await p.waitForTimeout(1500);
  await p.keyboard.press('s');
  await p.waitForFunction(() => (VB.store.kv.reps || []).length === 2, null, { timeout: 12000 });
  const reps = await p.evaluate(() => VB.store.kv.reps.map((r) => ({ num: r.num, secs: r.secs, hit: r.hit, paths: r.paths.length })));
  ok(reps.some((r) => r.num === '12') && reps.some((r) => r.num === null) && reps.every((r) => r.secs > 3 && r.hit >= 0 && r.hit <= r.secs && r.paths > 0), `S saves a rep with its number and ball paths (${reps.map((r) => r.secs.toFixed(1) + ' s').join(', ')})`);

  // Another delay while it runs.
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('ArrowRight');
  await p.waitForFunction(() => !document.querySelector('dialog.late').classList.contains('waiting') && VB.views.practice.now.late.delay === 6, null, { timeout: 12000 });
  await p.waitForTimeout(1200);
  l = await lag();
  ok(Math.abs(l - 6) < 0.45, `the arrow keys make it 6 seconds (${l.toFixed(2)})`);
  await p.keyboard.press('Escape');
  await p.waitForSelector('dialog.late', { state: 'detached' });

  // The page: play, compare, number, delete.
  ok(await p.locator('.rep-pic').count() === 2, 'both reps are on the page');
  await p.locator('.rep-pic').first().click();
  await p.waitForFunction(() => { const v = document.querySelector('dialog.rep-watch video'); return v && v.readyState > 1 && v.videoWidth > 0; });
  ok(true, 'a rep plays');
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'Compare' }).first().click();
  await p.waitForFunction(() => { const v = [...document.querySelectorAll('dialog[open] video')]; return v.length === 2 && v.every((x) => x.readyState > 1); });
  ok(true, 'two reps stand side by side');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('dialog[open]'));
  await p.getByRole('button', { name: 'More for this rep' }).first().click();
  await p.getByRole('menuitem', { name: /Delete/ }).click();
  if (await p.locator('dialog[open]').count()) await p.locator('dialog[open]').getByRole('button', { name: /Delete/ }).click();
  await p.waitForFunction(() => VB.store.kv.reps.length === 1);
  await p.waitForTimeout(300);
  const kept = () => p.evaluate(() => ({ reps: VB.store.kv.reps.map((r) => r.id), films: Object.keys(VB.store.kv).filter((k) => k.startsWith('repfilm:')).map((k) => k.slice(8)) }));
  await p.reload();
  await p.waitForSelector('.rep-pic');
  let k = await kept();
  assert.deepEqual([k.reps.length, k.films], [1, k.reps]);
  ok(true, 'after a reload the other rep and its film are still there, and nothing of the deleted one');

  // Taking the sample away leaves the coach's own reps where they can be seen.
  await p.evaluate(() => VB.store.removeSample());
  await p.goto(URL_ + '#/practice');
  await p.reload();
  await p.waitForSelector('.rep-pic');
  k = await kept();
  assert.deepEqual([k.reps.length, k.films, await p.evaluate(() => VB.store.data.matches.size)], [1, k.reps, 0]);
  ok(true, 'removing the sample data keeps saved reps');
  await b.close();
  assert.deepEqual(errors, []);
  console.log('ok  no page errors');
})().catch((e) => { console.error(e); process.exit(1); });
