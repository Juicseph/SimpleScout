/*
 * Drives the set tracker in Chromium with the two computer-drawn practice films in sample/, whose sets are known.
 *   node volleyball/test/aim.cjs [read | end | ways | keep]     one part, or all of them one after the other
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
  await p.getByRole('button', { name: camera === 'side' ? 'Beside the net' : 'Behind the end line' }).click();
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
const known = (p, i) => p.evaluate((k) => { const c = VB.SAMPLE_SETS.clips[k]; return { marks: c.video.court[0].marks, rows: VB.aimroom.rowsOf(c).map((r) => ({ t: r.t, call: r.call, type: r.type, x: r.r.x, d: r.r.d })), n: c.sets.length }; }, i);

const PARTS = {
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
    const off = c.rows.map((r, i) => [Math.abs(r.x - S.rows[i].x) / 0.0254, Math.abs(r.d - S.rows[i].d) / 0.0254]);
    ok(off.every(([x, d]) => x < 8 && d < 3), `clicked by hand they land within ${Math.ceil(Math.max(...off.map((o) => o[0])))} in along the net and ${Math.ceil(Math.max(...off.map((o) => o[1])))} in off it of the first reading`);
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
    const off = c.rows.map((r, i) => [Math.abs(r.x - S.rows[i].x) / 0.0254, Math.abs(r.d - S.rows[i].d) / 0.0254]);
    ok(off.every(([x, d]) => x < 4 && d < 9), `within ${Math.ceil(Math.max(...off.map((o) => o[0])))} in along the net and ${Math.ceil(Math.max(...off.map((o) => o[1])))} in off it of the first reading`);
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
    same(await cards(), 2, 'both samples are on the page');
    same(await p.locator('.aim-clip', { hasText: 'Computer-made sample, not real film' }).count(), 2, 'and say that they are computer-made');
    ok(/Clip by clip/.test(await p.locator('main').innerText()), 'with progress from clip to clip');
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
    await p.waitForFunction(() => document.querySelectorAll('.aim-clip').length === 1);
    await p.reload(); await p.waitForSelector('.aim-clip');
    same(await cards(), 1, 'a deleted sample clip stays away');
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
